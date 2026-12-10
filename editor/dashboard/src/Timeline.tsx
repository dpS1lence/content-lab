/**
 * Timeline editor (Labs header tab “Edit” → ?embed=1#/timeline): a big preview on top, a tall
 * full-width timeline below, properties in a pop-over when something is selected.
 *
 * Every change is an Op from src/lab/ops.ts (the same commands Claude runs with `lab edit`), saved at once
 * with a label into the shared undo history. Touching a track freezes what the engine decided there; the
 * chip in the track header shows “Auto” or “Mine” and hands it back. Clip changes ripple: graphics, sounds
 * and camera shots move with the footage they sit on.
 */
import { Player, type PlayerRef } from "@remotion/player";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { engineState } from "../../src/lab/engine";
import { placeElements } from "../../src/lab/framing";
import type { Asset } from "../../src/lab/library";
import { OVERLAY_KINDS, applyOps, opLabel, type Op, type OpEnv, type OverlayKind, type TrackName } from "../../src/lab/ops";
import { elementBoxPx } from "../../src/lab/place";
import type { Project } from "../../src/lab/schema";
import { bodyDurationMs, outputWords, toSegments, totalDurationMs } from "../../src/lab/timeline";
import { FPS, Short } from "../../src/templates/Short";
import { formats, unit } from "../../brand/tokens";
import type { HistoryView } from "../../scripts/lib/history";
import type { Filmstrip as Strip } from "../../scripts/lib/strips";
import { api, type Detail } from "./api";
import { t } from "./i18n";
import { Filmstrip, Icon, KIND_BG, LEVEL_BG, LEVEL_SHORT, OVERLAY_NAME, ROLE_BG, Wave, fmt, secs, type Sel } from "./TimelineBits";
import { AddMenu, HandoffMenu, HistoryMenu, Inspector } from "./TimelinePanels";

const HEAD = 176; // track header width
const H = { video: 78, speech: 54, camera: 44, gfx: 38, sfx: 40, music: 52 };
const STEPS = [100, 200, 500, 1000, 2000, 5000, 10000, 30000];
type Timed = { atMs: number; durationMs: number };
type Move = { ms: number; dx: number; dy: number };
type Ghost = { t: "trim"; i: number; inMs: number; outMs: number } | { t: "move"; i: number; dx: number; to: number } | null;

export const TimelineView: React.FC<{ d: Detail; title?: React.ReactNode }> = ({ d, title }) => {
  const [draft, setDraft] = useState<Project>(d.project);
  const [hist, setHist] = useState<HistoryView>(d.history);
  const [sel, setSel] = useState<Sel>(null);
  const [saving, setSaving] = useState<"" | "saving" | "saved" | "error">("");
  const [err, setErr] = useState("");
  const [menu, setMenu] = useState<"" | "add" | "history" | "handoff">("");
  // The line under the video: drag it to give the video more or less room. The tracks keep their height, so a
  // bigger video makes the whole panel taller and the page scrolls (remembered; double-click resets).
  // `chrome`: what sits above and below the video on screen (page bar, panel top bar, toolbar): the video may
  // grow only until it and the toolbar fill the screen, never past it.
  type Split = { stage: number; tracks: number; chrome?: number };
  const [room, setRoom] = useState<Split | null>(() => {
    try {
      const v = JSON.parse(localStorage.getItem("labs.edSplit") ?? "null") as Split | null;
      return v && v.stage > 0 && v.tracks > 0 ? v : null;
    } catch {
      return null;
    }
  });
  const [splitting, setSplitting] = useState(false);
  const dragSplit = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const stageEl = e.currentTarget.parentElement!;
    const main = stageEl.closest("main")!;
    // The tracks' height as you had it: measured the first time, kept after that.
    const tracks = room?.tracks ?? Math.max(260, Math.round((main.querySelector(".ed-tl") as HTMLElement).getBoundingClientRect().height));
    const chrome = Math.round(main.getBoundingClientRect().top + scrollY + (main.querySelector(".ed-top") as HTMLElement).offsetHeight + (main.querySelector(".ed-bar") as HTMLElement).offsetHeight + 8);
    const max = Math.max(140, innerHeight - chrome);
    const y0 = e.clientY + scrollY;
    const h0 = stageEl.getBoundingClientRect().height;
    let next: Split = { stage: Math.round(Math.min(max, h0)), tracks, chrome };
    setSplitting(true);
    const mv = (ev: PointerEvent) => {
      next = { stage: Math.round(Math.min(max, Math.max(140, h0 + ev.clientY + scrollY - y0))), tracks, chrome };
      setRoom(next);
    };
    const up = () => {
      removeEventListener("pointermove", mv);
      removeEventListener("pointerup", up);
      setSplitting(false);
      localStorage.setItem("labs.edSplit", JSON.stringify(next));
    };
    addEventListener("pointermove", mv);
    addEventListener("pointerup", up);
  };
  const resetSplit = () => {
    setRoom(null);
    localStorage.removeItem("labs.edSplit");
    localStorage.removeItem("labs.edStage");
    scrollTo(0, 0);
  };
  const [library, setLibrary] = useState<Asset[]>([]);
  const [strips, setStrips] = useState<Record<string, Strip>>({});
  const [peaks, setPeaks] = useState<{ id: string; hopMs: number; db: number[] } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [fitTotal, setFitTotal] = useState(() => totalDurationMs(d.project));
  const [snapOn, setSnapOn] = useState(true);
  const [ripple, setRipple] = useState(true);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [guide, setGuide] = useState<number | null>(null);
  const [tip, setTip] = useState<{ ms: number; text: string } | null>(null);
  const [ghost, setGhost] = useState<Ghost>(null);
  const [width, setWidth] = useState(1000);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const dragging = useRef(false);
  const pending = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const lastSaved = useRef(d.project.updated);
  const player = useRef<PlayerRef>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);

  // Claude (or the CLI) changed the project: take it, unless the user is mid-change.
  useEffect(() => {
    // Only newer state counts: a refresh that started before our last save must not roll the screen back.
    if (dragging.current || pending.current || d.project.updated <= lastSaved.current) return;
    lastSaved.current = d.project.updated;
    setDraft(d.project);
    setHist(d.history);
  }, [d.project, d.history]);

  useEffect(() => {
    void api.library("sfx,sticker,overlay").then(setLibrary).catch(() => {});
  }, [d.project.id]);
  // Filmstrips again whenever recordings come or go (e.g. a sped-up copy of a clip).
  const footageKey = draft.footage.map((f) => f.id).join("|");
  useEffect(() => {
    void api.filmstrips(d.project.id).then(setStrips).catch(() => {});
  }, [d.project.id, footageKey]);
  const musicId = draft.music?.asset;
  useEffect(() => {
    if (!musicId) return setPeaks(null);
    void api.peaks(musicId).then((p) => setPeaks({ id: musicId, ...p })).catch(() => {});
  }, [musicId]);

  const assets = useMemo(() => ({ ...Object.fromEntries(library.map((a) => [a.id, a])), ...d.assets }), [library, d.assets]);
  const env: OpEnv = useMemo(() => ({ transcripts: d.transcripts, assets, analysis: d.analysis ?? {}, ripple }), [d.transcripts, assets, d.analysis, ripple]);
  const eng = useMemo(() => engineState(draft, d.transcripts, assets, d.analysis ?? {}), [draft, d.transcripts, assets, d.analysis]);
  const segs = useMemo(() => toSegments(draft), [draft]);
  const words = useMemo(() => outputWords(draft, d.transcripts), [draft, d.transcripts]);
  const body = bodyDurationMs(draft);
  const total = totalDurationMs(draft);
  const playMs = (frame / FPS) * 1000;
  const shots = useMemo(
    () => draft.director.manual ?? eng.shots.map((s) => ({ startMs: s.startMs, endMs: s.endMs, kind: s.framing.kind, level: s.level ?? ("wide" as const) })),
    [draft.director.manual, eng.shots],
  );
  const sfx = draft.sound.auto ? eng.sfx : draft.sound.sfx;

  // ---------- geometry ----------
  useEffect(() => {
    const el = scroller.current;
    const sc = screen.current;
    if (!el || !sc) return;
    const ro = new ResizeObserver(() => {
      setWidth(el.clientWidth);
      setStage({ w: sc.clientWidth, h: sc.clientHeight });
    });
    ro.observe(el);
    ro.observe(sc);
    return () => ro.disconnect();
  }, []);
  const px = (Math.max(300, width - HEAD - 48) / Math.max(2000, fitTotal)) * zoom;
  const X = (ms: number) => ms * px;
  const step = STEPS.find((s) => s * px >= 64) ?? 60000;
  const ticks = Array.from({ length: Math.ceil(total / step) + 1 }, (_, i) => i * step);

  // Zoom with ⌘/Ctrl + wheel (or pinch), keeping the moment under the cursor in place.
  const zoomRef = useRef({ px, zoom });
  zoomRef.current = { px, zoom };
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const on = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const { px: p, zoom: z } = zoomRef.current;
      const nz = Math.max(0.5, Math.min(14, z * Math.exp(-e.deltaY * 0.004)));
      const cx = e.clientX - el.getBoundingClientRect().left - HEAD;
      const t = (el.scrollLeft + cx) / p;
      setZoom(nz);
      requestAnimationFrame(() => (el.scrollLeft = t * p * (nz / z) - cx));
    };
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, []);

  // ---------- player ----------
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const onFrame = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    p.addEventListener("frameupdate", onFrame);
    p.addEventListener("play", onPlay);
    p.addEventListener("pause", onPause);
    p.addEventListener("ended", onPause);
    return () => {
      p.removeEventListener("frameupdate", onFrame);
      p.removeEventListener("play", onPlay);
      p.removeEventListener("pause", onPause);
      p.removeEventListener("ended", onPause);
    };
  }, []);
  const seek = (ms: number) => player.current?.seekTo(Math.max(0, Math.min(Math.round((total / 1000) * FPS) - 1, Math.round((ms / 1000) * FPS))));
  const toggle = () => player.current?.toggle();
  // Keep the playhead in view while playing.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !playing) return;
    const x = HEAD + X(playMs);
    if (x > el.scrollLeft + el.clientWidth - 80 || x < el.scrollLeft + HEAD) el.scrollLeft = Math.max(0, x - HEAD - 60);
  });

  // ---------- saving + shared history ----------
  const push = useCallback((fn: () => Promise<{ project: Project; history: HistoryView }>, adopt = false) => {
    pending.current++;
    setSaving("saving");
    chain.current = chain.current
      .then(fn)
      .then((r) => {
        lastSaved.current = r.project.updated;
        setHist(r.history);
        if (adopt) setDraft(r.project);
        setSaving("saved");
        setErr("");
      })
      .catch((e: unknown) => {
        setSaving("error");
        setErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => void pending.current--);
  }, []);
  const commit = useCallback(
    (next: Project, label: string) => {
      setDraft(next);
      push(() => api.saveProject(next.id, next, label));
    },
    [push],
  );
  const run = (op: Op | Op[], label?: string) => {
    const ops = Array.isArray(op) ? op : [op];
    try {
      const next = applyOps(draft, ops, env);
      if (next !== draft) commit(next, label ?? opLabel(ops[0]));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  const speedOf = (footageId: string) => draft.footage.find((f) => f.id === footageId)?.speedOf?.factor ?? 1;
  const undo = () => (setSel(null), push(() => api.undo(draft.id), true));
  const redo = () => push(() => api.redo(draft.id), true);
  /** Clip speed: the server renders the sped-up copy, then the timeline adopts the new project. */
  const speed = (i: number, factor: number) =>
    new Promise<void>((done) => push(() => api.speed(draft.id, i, factor).finally(done), true));

  // ---------- dragging ----------
  /** Magnetic snapping to `cands`; shows the guide line where it caught. */
  const snapper = (cands: number[]) => (ms: number) => {
    if (!snapOn) return ms;
    let best = ms;
    let dist = 9 / px;
    let hit = false;
    for (const c of cands) if (Math.abs(c - ms) < dist) (dist = Math.abs(c - ms)), (best = c), (hit = true);
    setGuide(hit ? best : null);
    return best;
  };
  const points = (own: number[] = []) =>
    [
      0,
      body,
      total,
      playMs,
      ...(eng.payoff !== undefined ? [eng.payoff] : []),
      ...segs.map((s) => s.startMs),
      ...shots.map((s) => s.startMs),
      ...words.flatMap((w) => [w.startMs, w.endMs]),
      ...OVERLAY_KINDS.flatMap((k) => (draft.overlays[k] as unknown as Timed[]).flatMap((x) => [x.atMs, x.atMs + x.durationMs])),
      ...sfx.map((x) => x.atMs),
    ].filter((p) => !own.includes(p));

  const startDrag = (
    e: React.PointerEvent,
    ctl: { live?: (m: Move) => Op[]; ghost?: (m: Move) => void; done?: (m: Move) => { ops: Op[]; label?: string } | null; label?: string; click?: (ev: PointerEvent) => void },
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const x0 = e.clientX;
    const y0 = e.clientY;
    const base = draft;
    let moved = false;
    let last = base;
    let m: Move = { ms: 0, dx: 0, dy: 0 };
    dragging.current = true;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      const dy = ev.clientY - y0;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      moved = true;
      m = { ms: dx / px, dx, dy };
      if (ctl.live) {
        try {
          last = applyOps(base, ctl.live(m), env);
          setDraft(last);
        } catch {
          /* out of range: keep the last good state */
        }
      }
      ctl.ghost?.(m);
    };
    const up = (ev: PointerEvent) => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      dragging.current = false;
      setGuide(null);
      setTip(null);
      setGhost(null);
      if (!moved) return ctl.click?.(ev);
      if (ctl.live) {
        if (last !== base) commit(last, ctl.label ?? t("Change"));
      } else if (ctl.done) {
        const r = ctl.done(m);
        if (!r) return;
        try {
          const next = applyOps(base, r.ops, env);
          if (next !== base) commit(next, r.label ?? opLabel(r.ops[0]));
        } catch (e2) {
          setErr(e2 instanceof Error ? e2.message : String(e2));
        }
      }
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  };

  // Clips: trimming and reordering preview as a ghost; everything closes up when you let go.
  const trimClip = (e: React.PointerEvent, i: number, edge: "in" | "out") => {
    const s = segs[i];
    const dur = draft.footage.find((f) => f.id === s.footageId)?.durationMs ?? Infinity;
    const ws = d.transcripts[s.footageId] ?? [];
    // Source-time snap points: between words (never mid-word), and the playhead.
    const cands = [...ws.flatMap((w) => [w.startMs - 40, w.endMs + 40]), ...(playMs >= s.startMs && playMs <= s.startMs + (s.outMs - s.inMs) ? [s.inMs + (playMs - s.startMs)] : [])];
    const toOut = (src: number) => s.startMs + (src - s.inMs);
    const snap = (src: number) => {
      if (!snapOn) return src;
      let best = src;
      let dist = 9 / px;
      let hit = false;
      for (const c of cands) if (Math.abs(c - src) < dist) (dist = Math.abs(c - src)), (best = c), (hit = true);
      setGuide(hit ? toOut(best) : null);
      return best;
    };
    const at = (m: Move) =>
      edge === "in"
        ? { inMs: Math.round(Math.min(s.outMs - 200, Math.max(0, snap(s.inMs + m.ms)))), outMs: s.outMs }
        : { inMs: s.inMs, outMs: Math.round(Math.max(s.inMs + 200, Math.min(dur, snap(s.outMs + m.ms)))) };
    setSel({ t: "clip", i });
    startDrag(e, {
      ghost: (m) => {
        const g = at(m);
        setGhost({ t: "trim", i, ...g });
        const edgeOut = toOut(edge === "in" ? g.inMs : g.outMs);
        const delta = edge === "in" ? s.inMs - g.inMs : g.outMs - s.outMs;
        setTip({ ms: edgeOut, text: t("{delta} · length {len}", { delta: `${delta >= 0 ? "+" : "−"}${secs(Math.abs(delta))}`, len: secs(g.outMs - g.inMs) }) });
        seek(Math.min(body - 40, Math.max(0, edge === "in" ? edgeOut : edgeOut - 40)));
      },
      done: (m) => ({ ops: [{ type: "clip.trim", i, ...at(m) }] }),
    });
  };
  const moveClip = (e: React.PointerEvent, i: number) => {
    const s = segs[i];
    const len = s.outMs - s.inMs;
    // Free placement: the clip follows the pointer anywhere on the timeline (empty time is allowed). With “Snap”
    // on, its start or end snaps to the other clips' edges, 0 and the playhead, so butting clips together is easy.
    const edges = [0, playMs, ...segs.flatMap((x, j) => (j === i ? [] : [x.startMs, x.startMs + (x.outMs - x.inMs)]))];
    const place = (m: Move) => {
      let at = Math.max(0, s.startMs + m.ms);
      setGuide(null);
      if (snapOn) {
        let best = at;
        let dist = 10 / px;
        let hit: number | null = null;
        for (const c of edges) {
          if (Math.abs(c - at) < dist) (dist = Math.abs(c - at)), (best = c), (hit = c);
          if (Math.abs(c - (at + len)) < dist) (dist = Math.abs(c - (at + len))), (best = c - len), (hit = c);
        }
        at = Math.max(0, best);
        if (hit !== null) setGuide(hit);
      }
      return Math.round(at);
    };
    startDrag(e, {
      ghost: (m) => {
        const at = place(m);
        setGhost({ t: "move", i, dx: X(at - s.startMs), to: i });
        setTip({ ms: at, text: secs(at) });
      },
      done: (m) => {
        const at = place(m);
        return at === s.startMs ? null : { ops: [{ type: "clip.place", i, atMs: at }] };
      },
      click: () => setSel({ t: "clip", i }),
    });
  };

  const dragShotEdge = (e: React.PointerEvent, i: number) => {
    const end = shots[i].endMs;
    const snap = snapper([...points([end]), ...eng.beats]);
    startDrag(e, {
      live: (m) => {
        const t = snap(end + m.ms);
        setTip({ ms: t, text: fmt(t) });
        return [{ type: "shot.edge", i, endMs: t }];
      },
      label: t("Moved shot {n} boundary", { n: i + 1 }),
      click: () => setSel({ t: "shot", i }),
    });
  };

  const dragOverlay = (e: React.PointerEvent, k: OverlayKind, i: number, mode: "move" | "in" | "out") => {
    const x = (draft.overlays[k] as unknown as Timed[])[i];
    const end = x.atMs + x.durationMs;
    const snap = snapper(points([x.atMs, end]));
    startDrag(e, {
      live: (m) => {
        let patch: Partial<Timed>;
        if (mode === "move") {
          let at = snap(x.atMs + m.ms);
          if (at === x.atMs + m.ms) at = snap(end + m.ms) - x.durationMs; // nothing caught the start: try the end
          patch = { atMs: Math.max(0, at) };
          setTip({ ms: patch.atMs!, text: fmt(patch.atMs!) });
        } else if (mode === "out") {
          const tEnd = Math.max(x.atMs + 200, snap(end + m.ms));
          patch = { durationMs: tEnd - x.atMs };
          setTip({ ms: tEnd, text: t("stays {s}", { s: secs(tEnd - x.atMs) }) });
        } else {
          const tStart = Math.min(end - 200, Math.max(0, snap(x.atMs + m.ms)));
          patch = { atMs: tStart, durationMs: end - tStart };
          setTip({ ms: tStart, text: t("stays {s}", { s: secs(end - tStart) }) });
        }
        return [{ type: "overlay.set", kind: k, i, patch }];
      },
      label: mode === "move" ? t("Moved: {name}", { name: OVERLAY_NAME[k].toLowerCase() }) : t("Changed length: {name}", { name: OVERLAY_NAME[k].toLowerCase() }),
      click: () => {
        setSel({ t: "ov", k, i });
        if (k === "elements" && (playMs < x.atMs || playMs >= end)) seek(x.atMs + Math.min(600, x.durationMs / 2));
      },
    });
  };

  const dragSfx = (e: React.PointerEvent, i: number) => {
    const at0 = sfx[i].atMs;
    const snap = snapper([...points([at0]), ...eng.beats]);
    startDrag(e, {
      live: (m) => {
        const t = Math.max(0, snap(at0 + m.ms));
        setTip({ ms: t, text: fmt(t) });
        return [{ type: "sfx.set", i, patch: { atMs: t } }];
      },
      label: t("Moved sound"),
      click: () => setSel({ t: "sfx", i }),
    });
  };

  const dragMusic = (e: React.PointerEvent) => {
    const off = eng.musicOffset;
    startDrag(e, {
      live: (m) => {
        setTip({ ms: Math.max(0, playMs), text: t("song from {time}", { time: fmt(Math.max(0, off - m.ms)) }) });
        return [{ type: "music.set", patch: { offsetMs: off - m.ms } }];
      },
      label: t("Moved music"),
      click: () => setSel({ t: "music" }),
    });
  };

  const dragEnd = (e: React.PointerEvent) => {
    const dur = draft.overlays.endCard.durationMs;
    startDrag(e, {
      live: (m) => {
        const next = Math.round(Math.max(800, dur + m.ms));
        setTip({ ms: body + next, text: t("stays {s}", { s: secs(next) }) });
        return [{ type: "endcard.set", patch: { durationMs: next } }];
      },
      label: t("Changed end card length"),
      click: () => setSel({ t: "end" }),
    });
  };

  // ---------- selection actions ----------
  const wordRange = (i: number, j: number) => {
    const [a, b] = i <= j ? [i, j] : [j, i];
    const last = words[b];
    const seg = segs.find((s) => last.startMs >= s.startMs && last.startMs < s.startMs + (s.outMs - s.inMs));
    const segEnd = seg ? seg.startMs + (seg.outMs - seg.inMs) : last.endMs;
    const next = words[b + 1];
    return { fromMs: words[a].startMs, toMs: next && next.startMs < segEnd ? next.startMs : segEnd, text: words.slice(a, b + 1).map((w) => w.text.trim()).join(" ") };
  };
  const clickWord = (i: number, shift: boolean) => {
    if (shift && sel?.t === "word") {
      const j = words.findIndex((w) => w.startMs >= sel.fromMs);
      if (j >= 0) return setSel({ t: "word", ...wordRange(j, i) });
    }
    setSel({ t: "word", ...wordRange(i, i) });
    seek(words[i].startMs);
  };
  const deleteSel = () => {
    if (!sel) return;
    if (sel.t === "clip") run({ type: "clip.delete", i: sel.i });
    else if (sel.t === "word") run({ type: "clip.cut", fromMs: sel.fromMs, toMs: sel.toMs }, t("Cut “{text}”", { text: sel.text.slice(0, 24) }));
    else if (sel.t === "shot") run({ type: "shot.delete", i: sel.i });
    else if (sel.t === "ov") run({ type: "overlay.delete", kind: sel.k, i: sel.i }, t("Deleted: {name}", { name: OVERLAY_NAME[sel.k].toLowerCase() }));
    else if (sel.t === "sfx") run({ type: "sfx.delete", i: sel.i });
    else return;
    setSel(null);
  };
  const split = () => (sel?.t === "shot" ? run({ type: "shot.split", atMs: playMs }) : run({ type: "clip.split", atMs: playMs }));
  const fit = () => (setFitTotal(total), setZoom(1), scroller.current && (scroller.current.scrollLeft = 0));

  // Keyboard: space play · S split · ⌫ delete · ⌘Z/⇧⌘Z · ←/→ frame (⇧ = 1 s) · +/− zoom · Esc deselect.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      return e.shiftKey ? redo() : undo();
    }
    if (e.metaKey || e.ctrlKey) return;
    if (e.key === " ") (e.preventDefault(), toggle());
    else if (e.key === "Backspace" || e.key === "Delete") deleteSel();
    else if (e.key.toLowerCase() === "s" || e.key.toLowerCase() === "с") split();
    else if (e.key === "ArrowLeft") seek(playMs - (e.shiftKey ? 1000 : 1000 / FPS));
    else if (e.key === "ArrowRight") seek(playMs + (e.shiftKey ? 1000 : 1000 / FPS));
    else if (e.key === "=" || e.key === "+") setZoom((z) => Math.min(14, z * 1.25));
    else if (e.key === "-") setZoom((z) => Math.max(0.5, z / 1.25));
    else if (e.key === "Escape") (setSel(null), setMenu(""));
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    const away = () => setMenu("");
    addEventListener("keydown", on);
    addEventListener("pointerdown", away);
    return () => (removeEventListener("keydown", on), removeEventListener("pointerdown", away));
  }, []);

  // ---------- derived for rendering ----------
  const inputProps = useMemo(
    () => ({ project: draft, transcripts: d.transcripts, assets, analysis: d.analysis ?? {}, format: draft.format }),
    [draft, d.transcripts, assets, d.analysis],
  );
  const duration = Math.max(1, Math.round((total / 1000) * FPS));
  const same = (s: Sel) => JSON.stringify(s) === JSON.stringify(sel);
  type GfxItem = Timed & { asset?: string; screens?: string; kind?: string; src?: string; name?: string; text?: string; title?: string };
  const gfx = useMemo(() => {
    const items = OVERLAY_KINDS.flatMap((k) => (draft.overlays[k] as unknown as GfxItem[]).map((x, i) => ({ k, i, x })));
    const ends: number[] = [];
    const placed = [...items]
      .sort((a, b) => a.x.atMs - b.x.atMs)
      .map((it) => {
        let lane = ends.findIndex((end) => end <= it.x.atMs);
        if (lane < 0) lane = ends.length;
        ends[lane] = it.x.atMs + it.x.durationMs;
        return { ...it, lane };
      });
    return { placed, lanes: Math.max(1, ends.length) };
  }, [draft.overlays]);
  const gfxLabel = (k: OverlayKind, x: GfxItem) =>
    k === "elements" || k === "broll" ? assets[x.asset ?? ""]?.title ?? x.asset ?? "" : k === "devices" ? t("The app") : k === "motion" ? t("Scene · {kind}", { kind: String(x.kind ?? "") }) : x.name ?? x.text ?? x.title ?? x.src?.replace(/^lib:/, "") ?? OVERLAY_NAME[k];
  const musicDb = useMemo(() => {
    const dur = eng.track?.durationMs;
    if (!peaks || peaks.id !== musicId || !dur) return [];
    const out: number[] = [];
    const end = Math.min(total, draft.music?.endMs ?? total);
    for (let t = 0; t < end; t += 50) out.push(peaks.db[Math.floor(((eng.musicOffset + t) % dur) / peaks.hopMs)] ?? -60);
    return out;
  }, [peaks, musicId, eng.track, eng.musicOffset, total, draft.music?.endMs]);
  const dims = formats[draft.format];
  const places = useMemo(() => placeElements(draft, eng.shots, dims.width, dims.height, Boolean(draft.overlays.hook)), [draft, eng.shots, dims]);
  const sfxAssets = useMemo(() => library.filter((a) => a.type === "sfx"), [library]);
  const elementAssets = useMemo(() => library.filter((a) => a.type === "sticker" || a.type === "overlay"), [library]);
  const locked: Record<TrackName, boolean> = { clips: Boolean(draft.cut.manual), camera: Boolean(draft.director.manual?.length), sounds: !draft.sound.auto, music: Boolean(draft.music) && draft.music?.align !== "payoff" };

  const chip = (track: TrackName) =>
    locked[track] ? (
      <button className="ed-chip mine" title={t("You arranged this: the engine no longer touches it. Click to hand it back to automatic.")} onPointerDown={(e) => e.stopPropagation()} onClick={() => run({ type: "track.auto", track })}>
        <Icon n="lock" size={11} /> {t("Mine")}
      </button>
    ) : (
      <span className="ed-chip" title={t("The engine decides on its own. Touch anything here and it becomes yours, and the engine stops changing it.")}>
        <Icon n="auto" size={11} /> {t("Auto")}
      </span>
    );
  const head = (icon: string, name: string, hint: string, extra?: React.ReactNode) => (
    <div className="ed-head" title={hint}>
      <div className="ed-head-top">
        <span className="ed-head-name"><Icon n={icon} size={15} /> {name}</span>
        {extra ? <span className="ed-head-extra">{extra}</span> : null}
      </div>
      <small>{hint}</small>
    </div>
  );
  /** Click on an empty part of a track: move the playhead there (drag = scrub). */
  const lane = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const left = e.currentTarget.getBoundingClientRect().left;
    const to = (cx: number) => seek((cx - left) / px);
    to(e.clientX);
    setSel(null);
    const mv = (ev: PointerEvent) => to(ev.clientX);
    const up = () => (removeEventListener("pointermove", mv), removeEventListener("pointerup", up));
    addEventListener("pointermove", mv);
    addEventListener("pointerup", up);
  };

  // Elements on the video: drag to place, corner to resize.
  const k = (stage.w / dims.width) * unit(dims.width, dims.height);
  const onVideo = draft.overlays.elements
    .map((el, i) => ({ el, i, at: places[i] }))
    .filter(({ el, at }) => at && playMs >= el.atMs && playMs < el.atMs + el.durationMs);
  const dragElement = (e: React.PointerEvent, i: number, mode: "move" | "size") => {
    const el = draft.overlays.elements[i];
    const at = places[i];
    setSel({ t: "ov", k: "elements", i });
    startDrag(e, {
      live: (m) =>
        mode === "move"
          ? [{ type: "overlay.set", kind: "elements", i, patch: { x: +Math.min(0.96, Math.max(0.04, at.x + m.dx / stage.w)).toFixed(4), y: +Math.min(0.96, Math.max(0.04, at.y + m.dy / stage.h)).toFixed(4) } }]
          : [{ type: "overlay.set", kind: "elements", i, patch: { size: Math.round(Math.min(900, Math.max(140, el.size * at.scale + (m.dx + m.dy) / k))), x: at.x, y: at.y } }],
      label: mode === "move" ? t("Moved element on the video") : t("Resized element"),
    });
  };

  return (
    <main className={`ed ${room ? "grown" : ""} ${splitting ? "splitting" : ""}`} style={room ? { gridTemplateRows: `auto min(${room.stage}px, max(140px, 100vh - ${room.chrome ?? 180}px)) auto minmax(${room.tracks}px, 1fr)` } : undefined}>
      {/* Top bar */}
      <div className="ed-top">
        <div className="ed-title">{title ?? <h1>{draft.title}</h1>}</div>
        <span className="ed-dur">{fmt(total)}</span>
        <span className="grow" />
        <span className={`ed-save ${saving}`}>{saving === "saving" ? t("Saving…") : saving === "saved" ? t("Saved ✓") : saving === "error" ? t("Not saved") : ""}</span>
        <button className="ed-btn" onClick={undo} disabled={!hist.undo.length} title={t("Undo (⌘Z)")}><Icon n="undo" /></button>
        <button className="ed-btn" onClick={redo} disabled={!hist.redo} title={t("Redo (⇧⌘Z)")}><Icon n="redo" /></button>
        <span className="ed-anchor">
          <button className={`ed-btn ${menu === "history" ? "on" : ""}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => setMenu(menu === "history" ? "" : "history")} title={t("All changes, yours and Claude’s")}><Icon n="history" /> {t("History")}</button>
          {menu === "history" ? <HistoryMenu hist={hist} onUndo={undo} onRedo={redo} onClose={() => setMenu("")} /> : null}
        </span>
        <span className="ed-anchor">
          <button className="ed-btn primary" onPointerDown={(e) => e.stopPropagation()} onClick={() => setMenu(menu === "handoff" ? "" : "handoff")}><Icon n="send" /> {t("Hand to Claude")}</button>
          {menu === "handoff" ? <HandoffMenu projectId={draft.id} open={d.handoff?.status === "open"} at={d.handoff?.at} onClose={() => setMenu("")} /> : null}
        </span>
      </div>
      {err ? <div className="ed-err" onClick={() => setErr("")}>{err}</div> : null}

      {/* Preview */}
      <div className="ed-stage" onPointerDown={() => setSel(null)}>
        <div className={`ed-split ${splitting ? "on" : ""}`} role="separator" aria-orientation="horizontal" title={t("Drag to make the video bigger or smaller · double-click to reset")} onPointerDown={dragSplit} onDoubleClick={resetSplit} />
        <div className="ed-screen" ref={screen} onClick={toggle}>
          <Player ref={player} component={Short} inputProps={inputProps} durationInFrames={duration} fps={FPS} compositionWidth={dims.width} compositionHeight={dims.height} style={{ width: "100%", height: "100%" }} controls={false} spaceKeyToPlayOrPause={false} acknowledgeRemotionLicense />
          {onVideo.map(({ el, i, at }) => {
            const box = elementBoxPx(el.size, el.card);
            const w = box.w * at.scale * k;
            const h = box.h * at.scale * k;
            return (
              <div key={i} className={`ed-handle ${same({ t: "ov", k: "elements", i }) ? "sel" : ""}`} style={{ left: at.x * stage.w - w / 2, top: at.y * stage.h - h / 2, width: w, height: h }} title={t("Drag to move the element")} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => dragElement(e, i, "move")}>
                <i onPointerDown={(e) => dragElement(e, i, "size")} title={t("Drag to resize")} />
              </div>
            );
          })}
        </div>
        <Inspector sel={sel} draft={draft} eng={eng} segs={segs} assets={assets} sfxAssets={sfxAssets} elementAssets={elementAssets} run={run} onSpeed={speed} onClose={() => setSel(null)} onDelete={deleteSel} />
      </div>

      {/* Transport + tools */}
      <div className="ed-bar">
        <button className="ed-play" onClick={toggle} title={t("Play / pause (Space)")}><Icon n={playing ? "pause" : "play"} size={18} fill /></button>
        <span className="ed-time"><b>{fmt(playMs)}</b> / {fmt(total)}</span>
        <span className="ed-sep" />
        <button className="ed-btn" onClick={split} title={t("Splits the clip in two at the red line (S)")}><Icon n="cut" /> {t("Split")}</button>
        <button className="ed-btn" onClick={deleteSel} disabled={!sel || sel.t === "music" || sel.t === "end"} title={t("Deletes the selection (⌫)")}><Icon n="trash" /> {t("Delete")}</button>
        <span className="ed-anchor">
          <button className={`ed-btn ${menu === "add" ? "on" : ""}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => setMenu(menu === "add" ? "" : "add")} title={t("Add an element, sound or take")}><Icon n="plus" /> {t("Add")}</button>
          {menu === "add" ? <AddMenu draft={draft} playMs={Math.round(playMs)} sfxAssets={sfxAssets} elementAssets={elementAssets} run={run} onClose={() => setMenu("")} /> : null}
        </span>
        <span className="ed-sep" />
        <button className={`ed-btn toggle ${snapOn ? "on" : ""}`} onClick={() => setSnapOn(!snapOn)} title={t("Snap: blocks stick to words, cuts and the red line")}><Icon n="magnet" /> <span>{t("Snap")}</span></button>
        <button className={`ed-btn toggle ${ripple ? "on" : ""}`} onClick={() => setRipple(!ripple)} title={t("When you cut or move a clip, the graphics, sounds and shots on it move with it")}><Icon n="link" /> <span>{t("Everything follows the clips")}</span></button>
        <span className="grow" />
        <button className="ed-btn" onClick={() => setZoom((z) => Math.max(0.5, z / 1.25))} title={t("Zoom out (−)")}>−</button>
        <input className="ed-zoom" type="range" min={0.5} max={14} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} title={t("Timeline scale (⌘ + scroll)")} />
        <button className="ed-btn" onClick={() => setZoom((z) => Math.min(14, z * 1.25))} title={t("Zoom in (+)")}>+</button>
        <button className="ed-btn" onClick={fit} title={t("Fit the whole video")}><Icon n="fit" /></button>
      </div>

      {/* Timeline */}
      <div className="ed-tl" ref={scroller}>
        <div className="ed-inner" style={{ width: HEAD + X(total) + 160 }}>
          <div className="ed-row ed-ruler">
            <div className="ed-head ed-corner" />
            <div className="ed-lane" onPointerDown={lane}>
              {ticks.map((t) => (
                <span key={t} className="ed-tick" style={{ left: X(t) }}>{step < 1000 ? (t / 1000).toFixed(1) : t / 1000}s</span>
              ))}
              {eng.payoff !== undefined ? <span className="ed-payoff" style={{ left: X(eng.payoff) }} title={t("The payoff: the moment the video builds towards (the music and bass hit land here)")}>★</span> : null}
              {tip ? <span className="ed-tip" style={{ left: X(tip.ms) }}>{tip.text}</span> : null}
            </div>
          </div>

          {/* Video */}
          <div className="ed-row" style={{ height: H.video }}>
            {head("film", t("Video"), t("Clips in order"), chip("clips"))}
            <div className="ed-lane" onPointerDown={lane}>
              {segs.map((s, i) => {
                const g = ghost?.t === "trim" && ghost.i === i ? ghost : null;
                const inMs = g ? g.inMs : s.inMs;
                const outMs = g ? g.outMs : s.outMs;
                const lift = ghost?.t === "move" && ghost.i === i ? ghost.dx : 0;
                const w = X(outMs - inMs);
                const left = X(s.startMs + (inMs - s.inMs));
                return (
                  <div key={i} className={`ed-block clip ${same({ t: "clip", i }) ? "sel" : ""} ${lift ? "lift" : ""} ${g ? "trimming" : ""}`} style={{ left, width: w, transform: lift ? `translateX(${lift}px)` : undefined }}
                    title={t("Clip {n} from {src} · {len}\nDrag to reorder. The edges trim it.", { n: i + 1, src: s.footageId, len: secs(outMs - inMs) })}
                    onPointerDown={(e) => moveClip(e, i)}>
                    <Filmstrip strip={strips[s.footageId]} inMs={inMs} widthPx={w} pxPerMs={px} height={H.video - 10} />
                    <span className="ed-badge">{i + 1}</span>
                    {speedOf(s.footageId) !== 1 ? <span className="ed-speed">×{speedOf(s.footageId)}</span> : null}
                    {w > 70 ? <span className="ed-len">{secs(outMs - inMs)}</span> : null}
                    <span className="ed-grip l" onPointerDown={(e) => trimClip(e, i, "in")} title={t("Drag to trim the start")} />
                    <span className="ed-grip r" onPointerDown={(e) => trimClip(e, i, "out")} title={t("Drag to trim the end")} />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Speech */}
          <div className="ed-row" style={{ height: H.speech }}>
            {head("mic", t("Speech"), t("Click a word to cut it"))}
            <div className="ed-lane" onPointerDown={lane}>
              {segs.map((s, i) => {
                const e = d.analysis?.[s.footageId]?.energy;
                return e ? (
                  <div key={i} className="ed-speech" style={{ left: X(s.startMs), width: X(s.outMs - s.inMs) }}>
                    <Wave db={e.db.slice(Math.floor(s.inMs / e.hopMs), Math.ceil(s.outMs / e.hopMs))} />
                  </div>
                ) : null;
              })}
              {words.map((w, i) => {
                const wpx = X(w.endMs - w.startMs);
                const on = sel?.t === "word" && w.startMs >= sel.fromMs && w.startMs < sel.toMs;
                return (
                  <button key={i} className={`ed-word ${on ? "sel" : ""}`} style={{ left: X(w.startMs), width: Math.max(3, wpx - 1) }} title={`„${w.text.trim()}“ · ${fmt(w.startMs)}`} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => clickWord(i, e.shiftKey)}>
                    {wpx > 22 ? w.text.trim() : ""}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Camera */}
          <div className="ed-row" style={{ height: H.camera }}>
            {head("camera", t("Camera"), t("How close and how it moves"), <>{chip("camera")}<button className="ed-mini" title={t("New shot from the red line")} onPointerDown={(e) => e.stopPropagation()} onClick={() => run({ type: "shot.split", atMs: playMs })}><Icon n="plus" size={11} /></button></>)}
            <div className="ed-lane" onPointerDown={lane}>
              {shots.map((s, i) => (
                <div key={i} className={`ed-block shot lv-${s.level} ${same({ t: "shot", i }) ? "sel" : ""}`} style={{ left: X(s.startMs), width: X(s.endMs - s.startMs) }}
                  title={`${LEVEL_BG[s.level]}${s.kind !== "none" ? ` · ${KIND_BG[s.kind]}` : ""}\n${fmt(s.startMs)} – ${fmt(s.endMs)}`}
                  onPointerDown={(e) => (e.stopPropagation(), setSel({ t: "shot", i }))}>
                  <i className={`ed-frame ${s.level}`} />
                  <span><b>{LEVEL_SHORT[s.level]}</b>{s.kind !== "none" ? ` · ${KIND_BG[s.kind]}` : ""}</span>
                  {i < shots.length - 1 ? <span className="ed-grip r thin" onPointerDown={(e) => dragShotEdge(e, i)} title={t("Drag to move the shot change")} /> : null}
                </div>
              ))}
            </div>
          </div>

          {/* Graphics */}
          <div className="ed-row" style={{ height: 8 + gfx.lanes * H.gfx }}>
            {head("layers", t("Graphics"), t("Elements and screens on the video"))}
            <div className="ed-lane" onPointerDown={lane}>
              {gfx.placed.map(({ k: kind, i, x, lane: ln }) => (
                <div key={`${kind}${i}`} className={`ed-block gfx g-${kind} ${same({ t: "ov", k: kind, i }) ? "sel" : ""}`} style={{ left: X(x.atMs), width: X(x.durationMs), top: 5 + ln * H.gfx, height: H.gfx - 6 }}
                  title={`${OVERLAY_NAME[kind]}: ${gfxLabel(kind, x)}\n${fmt(x.atMs)} · ${t("stays {s}", { s: secs(x.durationMs) })}`}
                  onPointerDown={(e) => dragOverlay(e, kind, i, "move")}>
                  {(kind === "elements" || kind === "broll") && assets[x.asset ?? ""]?.thumb ? <img src={`/footage/${assets[x.asset!].thumb}`} alt="" draggable={false} /> : null}
                  <span>{gfxLabel(kind, x)}</span>
                  <span className="ed-grip l thin" onPointerDown={(e) => dragOverlay(e, kind, i, "in")} />
                  <span className="ed-grip r thin" onPointerDown={(e) => dragOverlay(e, kind, i, "out")} />
                </div>
              ))}
              {draft.overlays.endCard.enabled && draft.overlays.endCard.style === "app" ? (
                <div className={`ed-block gfx g-end ${same({ t: "end" }) ? "sel" : ""}`} style={{ left: X(body), width: X(draft.overlays.endCard.durationMs), top: 5, height: H.gfx - 6 }} title={t("End: the call-to-action card")} onPointerDown={(e) => (e.stopPropagation(), setSel({ t: "end" }))}>
                  <span>{t("End · call to action")}</span>
                  <span className="ed-grip r thin" onPointerDown={dragEnd} />
                </div>
              ) : null}
            </div>
          </div>

          {/* Sounds */}
          <div className="ed-row" style={{ height: H.sfx }}>
            {head("bell", t("Sounds"), t("Effects at an exact moment"), chip("sounds"))}
            <div className="ed-lane" onPointerDown={lane}>
              {sfx.map((x, i) => {
                const a = assets[x.asset];
                const name = x.role ? ROLE_BG[x.role] ?? x.role : a?.title ?? x.asset;
                return (
                  <div key={i} className={`ed-block sfx ${same({ t: "sfx", i }) ? "sel" : ""}`} style={{ left: X(x.atMs), width: Math.max(26, X(Math.min(a?.durationMs ?? 500, 3400))) }}
                    title={`${name} · ${fmt(x.atMs)} · ${t("volume {n}%", { n: Math.round(x.volume * 100) })}\n${a?.title ?? ""}`}
                    onPointerDown={(e) => dragSfx(e, i)}>
                    <i className="ed-vol" style={{ height: `${Math.max(12, Math.min(100, x.volume * 220))}%` }} />
                    <span>{name}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Music */}
          <div className="ed-row" style={{ height: H.music }}>
            {head("music", t("Music"), t("Drag to place the drop"), draft.music ? chip("music") : null)}
            <div className="ed-lane" onPointerDown={lane}>
              {draft.music && (draft.music.asset || draft.music.file) ? (
                <div className={`ed-block music ${same({ t: "music" }) ? "sel" : ""}`} style={{ left: 0, width: X(Math.min(total, draft.music.endMs ?? total)) }} title={`${eng.track?.title ?? draft.music.asset}\n${t("Drag left/right to place the song. The yellow marks are its drops.")}`} onPointerDown={dragMusic}>
                  <Wave db={musicDb} />
                  {eng.beats.filter((t) => t < total).map((t) => <i key={`b${t}`} className="ed-beat" style={{ left: X(t) }} />)}
                  {(eng.track?.music?.drops ?? []).map((dr) => dr - eng.musicOffset).filter((d) => d > 0 && d < total).map((d) => <i key={d} className="ed-drop" style={{ left: X(d) }} title={t("Drop in the music")} />)}
                  <span className="ed-music-name">{eng.track?.title ?? draft.music.asset}</span>
                </div>
              ) : (
                <span className="ed-empty">{t("No music")}</span>
              )}
            </div>
          </div>

          {guide !== null ? <i className="ed-guide" style={{ left: HEAD + X(guide) }} /> : null}
          <i className="ed-playhead" style={{ left: HEAD + X(playMs) }} />
        </div>
      </div>
    </main>
  );
};
