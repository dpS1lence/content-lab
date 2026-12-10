/** Pop-overs of the timeline editor: properties of the selection, the add menu, history and the hand-off. */
import { useEffect, useRef, useState } from "react";
import type { EngineState } from "../../src/lab/engine";
import type { Asset } from "../../src/lab/library";
import type { Op } from "../../src/lab/ops";
import { SHOT_KINDS, SHOT_LEVELS, type ManualShot, type Project } from "../../src/lab/schema";
import type { Segment } from "../../src/lab/timeline";
import type { HistoryView } from "../../scripts/lib/history";
import { api } from "./api";
import { locale, t } from "./i18n";
import { Icon, KIND_BG, LEVEL_SHORT, OVERLAY_NAME, ROLE_BG, fmt, secs, type Sel } from "./TimelineBits";

type Run = (op: Op | Op[], label?: string) => void;

/** Seconds field: commits on Enter or when you leave it (one undo step, not one per keystroke). */
const Num: React.FC<{ ms: number; on: (ms: number) => void; step?: number }> = ({ ms, on, step = 0.05 }) => {
  const [v, setV] = useState((ms / 1000).toFixed(2));
  useEffect(() => setV((ms / 1000).toFixed(2)), [ms]);
  const commit = () => {
    const n = Math.round(Number(v) * 1000);
    if (Number.isFinite(n) && n !== ms) on(n);
    else setV((ms / 1000).toFixed(2));
  };
  return <input type="number" step={step} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />;
};

/** Slider that commits when released. */
const Slide: React.FC<{ value: number; min: number; max: number; step: number; on: (v: number) => void; show?: (v: number) => string }> = ({ value, min, max, step, on, show }) => {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => v !== value && on(v);
  return (
    <span className="ed-slide">
      <input type="range" min={min} max={max} step={step} value={v} onChange={(e) => setV(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
      <em>{show ? show(v) : v}</em>
    </span>
  );
};

const useAudio = () => {
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => audio.current?.pause(), []);
  return (file?: string) => {
    if (!file) return;
    audio.current?.pause();
    audio.current = new Audio(`/footage/${file}`);
    void audio.current.play();
  };
};

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

/** Clip speed: preset buttons plus an exact value (×0.25 … ×4). Sound keeps its pitch. */
const SpeedPicker: React.FC<{ factor: number; on: (factor: number) => Promise<void> }> = ({ factor, on }) => {
  const [busy, setBusy] = useState<number | null>(null);
  const [text, setText] = useState(String(factor));
  useEffect(() => setText(String(factor)), [factor]);
  const pick = (f: number) => {
    if (busy !== null || !(f >= 0.25 && f <= 4) || Math.abs(f - factor) < 0.001) return;
    setBusy(f);
    void on(Math.round(f * 100) / 100).finally(() => setBusy(null));
  };
  return (
    <div className="ed-speedpick">
      <span className="ed-speedpick-label">{t("Speed")}</span>
      <div className="ed-seg">
        {SPEEDS.map((f) => (
          <button key={f} className={Math.abs(f - factor) < 0.001 ? "on" : ""} disabled={busy !== null} onClick={() => pick(f)}>
            ×{f}
          </button>
        ))}
      </div>
      <label className="ed-speedpick-own">
        {t("Exact")} ×
        <input type="number" min={0.25} max={4} step={0.05} value={text} disabled={busy !== null}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && pick(Number(text))}
          onBlur={() => pick(Number(text))} />
      </label>
      <p className="ed-note">{busy !== null ? t("Making the clip ×{n}… (a few seconds)", { n: busy }) : factor === 1 ? t("Normal speed. The voice keeps its pitch when sped up.") : t("The clip runs at ×{n}. ×1 restores the original.", { n: factor })}</p>
    </div>
  );
};

export const Inspector: React.FC<{
  sel: Sel;
  draft: Project;
  eng: EngineState;
  segs: Segment[];
  assets: Record<string, Asset>;
  sfxAssets: Asset[];
  elementAssets: Asset[];
  run: Run;
  onSpeed: (i: number, factor: number) => Promise<void>;
  onClose: () => void;
  onDelete: () => void;
}> = ({ sel, draft, eng, segs, assets, sfxAssets, elementAssets, run, onSpeed, onClose, onDelete }) => {
  const play = useAudio();
  if (!sel) return null;
  let title = "";
  let hint = "";
  let body: React.ReactNode = null;
  let canDelete = true;

  if (sel.t === "clip") {
    const s = segs[sel.i];
    if (!s) return null;
    title = t("Clip {n}", { n: sel.i + 1 });
    hint = t("A piece of the recording. Drag it to reorder; its edges trim it. Graphics and sounds on it move with it.");
    canDelete = segs.length > 1;
    body = (
      <>
        <label>{t("From the recording")}<select value={s.footageId} onChange={(e) => run({ type: "clip.set", i: sel.i, footageId: e.target.value })}>{draft.footage.filter((f) => f.kind !== "audio").map((f) => <option key={f.id} value={f.id}>{f.source ?? f.id}</option>)}</select></label>
        <label>{t("Starts at")}<Num ms={s.inMs} on={(n) => run({ type: "clip.trim", i: sel.i, inMs: n })} /></label>
        <label>{t("Ends at")}<Num ms={s.outMs} on={(n) => run({ type: "clip.trim", i: sel.i, outMs: n })} /></label>
        <p className="ed-note">{t("Length {len}", { len: secs(s.outMs - s.inMs) })}</p>
        <SpeedPicker key={sel.i} factor={draft.footage.find((f) => f.id === s.footageId)?.speedOf?.factor ?? 1} on={(f) => onSpeed(sel.i, f)} />
      </>
    );
  } else if (sel.t === "word") {
    title = `„${sel.text}“`;
    hint = t("Selected words from the speech. Cutting removes them from the video and closes the gap. Shift+click another word selects everything between them.");
    canDelete = false;
    body = (
      <>
        <p className="ed-note">{fmt(sel.fromMs)} – {fmt(sel.toMs)} · {secs(sel.toMs - sel.fromMs)}</p>
        <button className="ed-danger" onClick={() => (run({ type: "clip.cut", fromMs: sel.fromMs, toMs: sel.toMs }, t("Cut “{text}”", { text: sel.text.slice(0, 24) })), onClose())}><Icon n="cut" /> {t("Cut from the video")}</button>
        <button onClick={() => run({ type: "clip.split", atMs: sel.fromMs })}>{t("Split the clip here")}</button>
      </>
    );
  } else if (sel.t === "shot") {
    const m: ManualShot | undefined = draft.director.manual?.[sel.i] ?? (eng.shots[sel.i] && { startMs: eng.shots[sel.i].startMs, endMs: eng.shots[sel.i].endMs, kind: eng.shots[sel.i].framing.kind, level: eng.shots[sel.i].level ?? "wide" });
    if (!m) return null;
    title = t("Shot {n}", { n: sel.i + 1 });
    hint = t("How close the camera is to the face and how it moves through this stretch. The camera always follows the face.");
    body = (
      <>
        <p className="ed-note">{fmt(m.startMs)} – {fmt(m.endMs)}</p>
        <div className="ed-seg">
          {SHOT_LEVELS.map((l) => (
            <button key={l} className={m.level === l ? "on" : ""} onClick={() => run({ type: "shot.set", i: sel.i, level: l })}>{LEVEL_SHORT[l]}</button>
          ))}
        </div>
        <label>{t("Movement")}<select value={m.kind} onChange={(e) => run({ type: "shot.set", i: sel.i, kind: e.target.value as ManualShot["kind"] })}>{SHOT_KINDS.map((k) => <option key={k} value={k}>{KIND_BG[k]}</option>)}</select></label>
      </>
    );
  } else if (sel.t === "ov") {
    const x = (draft.overlays[sel.k] as unknown as { atMs: number; durationMs: number; asset?: string; size?: number; anim?: string; x?: number }[])[sel.i];
    if (!x) return null;
    const set = (patch: Record<string, unknown>) => run({ type: "overlay.set", kind: sel.k, i: sel.i, patch });
    title = OVERLAY_NAME[sel.k];
    hint = sel.k === "elements" ? t("A picture that pops up beside the face. You can grab it and move it right on the video.") : t("A graphic on the video. Drag it along the timeline; its edges change how long it stays.");
    body = (
      <>
        <label>{t("Appears at")}<Num ms={x.atMs} on={(n) => set({ atMs: n })} /></label>
        <label>{t("Stays")}<Num ms={x.durationMs} on={(n) => set({ durationMs: n })} /></label>
        {sel.k === "elements" ? (
          <>
            <label>{t("Picture")}<select value={x.asset} onChange={(e) => set({ asset: e.target.value })}>{elementAssets.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select></label>
            <label>{t("Size")}<Slide value={x.size ?? 380} min={160} max={720} step={10} on={(v) => set({ size: v })} show={(v) => `${v}`} /></label>
            <label>{t("Enters with")}<select value={x.anim ?? "pop"} onChange={(e) => set({ anim: e.target.value })}>{[["pop", t("pop in")], ["rise", t("rise")], ["slide", t("slide")], ["drop", t("fall")], ["spin", t("spin")], ["emerge", t("from behind the person")]].map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
            <button disabled={x.x === undefined} onClick={() => set({ x: null, y: null })}><Icon n="auto" /> {t("Place automatically (away from the face)")}</button>
          </>
        ) : null}
      </>
    );
  } else if (sel.t === "end") {
    const e = draft.overlays.endCard;
    title = t("End · call to action");
    hint = t("The card at the end with the call-to-action button.");
    canDelete = false;
    body = <label>{t("Stays")}<Num ms={e.durationMs} on={(n) => run({ type: "endcard.set", patch: { durationMs: Math.max(800, n) } })} /></label>;
  } else if (sel.t === "sfx") {
    const x = (draft.sound.auto ? eng.sfx : draft.sound.sfx)[sel.i];
    if (!x) return null;
    title = x.role ? ROLE_BG[x.role] ?? x.role : t("Sound");
    hint = t("A short sound effect at an exact moment. Drag it along the timeline to move it.");
    body = (
      <>
        <label>{t("Moment")}<Num ms={x.atMs} on={(n) => run({ type: "sfx.set", i: sel.i, patch: { atMs: n } })} /></label>
        <label>{t("Strength")}<Slide value={x.volume} min={0} max={1} step={0.02} on={(v) => run({ type: "sfx.set", i: sel.i, patch: { volume: v } })} show={(v) => `${Math.round(v * 100)}%`} /></label>
        <label>{t("Sound")}<select value={x.asset} onChange={(e) => (run({ type: "sfx.set", i: sel.i, patch: { asset: e.target.value } }), play(sfxAssets.find((a) => a.id === e.target.value)?.file))}>{sfxAssets.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select></label>
        <button onClick={() => play(assets[x.asset]?.file)}><Icon n="play" fill /> {t("Listen")}</button>
      </>
    );
  } else if (sel.t === "music" && draft.music) {
    const m = draft.music;
    title = t("Music");
    hint = t("The background song. Drag it left/right so its drop (the yellow marks) lands where you want.");
    canDelete = false;
    body = (
      <>
        <p className="ed-note">{eng.track?.title ?? m.asset}</p>
        <label>{t("Strength")}<Slide value={m.volume} min={0} max={0.5} step={0.01} on={(v) => run({ type: "music.set", patch: { volume: v } })} show={(v) => `${Math.round(v * 100)}%`} /></label>
        <label>{t("Song starts from")}<Num ms={eng.musicOffset} on={(n) => run({ type: "music.set", patch: { offsetMs: n } })} step={0.1} /></label>
        <button disabled={m.align === "payoff"} onClick={() => run({ type: "track.auto", track: "music" })}><Icon n="auto" /> {t("Drop on the payoff (★)")}</button>
      </>
    );
  } else return null;

  return (
    <aside className="ed-pop" onPointerDown={(e) => e.stopPropagation()}>
      <div className="ed-hd">
        <h3>{title}</h3>
        <button className="ed-x" onClick={onClose} aria-label={t("Close")}><Icon n="close" size={14} /></button>
      </div>
      <p className="ed-hint">{hint}</p>
      <div className="ed-fields">{body}</div>
      {canDelete ? <button className="ed-danger" onClick={onDelete}><Icon n="trash" /> {t("Delete")}</button> : null}
    </aside>
  );
};

/** ＋ Add: elements, sounds and takes, placed at the playhead. */
export const AddMenu: React.FC<{ draft: Project; playMs: number; sfxAssets: Asset[]; elementAssets: Asset[]; run: Run; onClose: () => void }> = ({ draft, playMs, sfxAssets, elementAssets, run, onClose }) => {
  const [tab, setTab] = useState<"el" | "sfx" | "clip">("el");
  const play = useAudio();
  return (
    <div className="ed-menu ed-add" onPointerDown={(e) => e.stopPropagation()}>
      <div className="ed-hd">
        <div className="ed-seg">
          <button className={tab === "el" ? "on" : ""} onClick={() => setTab("el")}>{t("Elements")}</button>
          <button className={tab === "sfx" ? "on" : ""} onClick={() => setTab("sfx")}>{t("Sounds")}</button>
          <button className={tab === "clip" ? "on" : ""} onClick={() => setTab("clip")}>{t("Footage")}</button>
        </div>
        <button className="ed-x" onClick={onClose} aria-label={t("Close")}><Icon n="close" size={14} /></button>
      </div>
      <p className="ed-hint">{tab === "clip" ? t("Adds the whole recording as a new clip at the end. Then trim and move it.") : t("Added at {time} (where the red line is).", { time: fmt(playMs) })}</p>
      {tab === "el" ? (
        <div className="ed-grid">
          {elementAssets.map((a) => (
            <button key={a.id} title={a.title} onClick={() => (run({ type: "element.add", asset: a.id, atMs: playMs }), onClose())}>
              <img src={`/footage/${a.thumb ?? a.file}`} alt="" loading="lazy" />
              <span>{a.title}</span>
            </button>
          ))}
        </div>
      ) : tab === "sfx" ? (
        <ul className="ed-list">
          {sfxAssets.map((a) => (
            <li key={a.id}>
              <button className="ed-x" onClick={() => play(a.file)} aria-label={t("Listen")}><Icon n="play" size={12} fill /></button>
              <span>{a.title}</span>
              <em>{a.durationMs ? `${(a.durationMs / 1000).toFixed(1)} s` : ""}</em>
              <button onClick={() => run({ type: "sfx.add", asset: a.id, atMs: playMs })}><Icon n="plus" size={12} /> {t("Add")}</button>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="ed-list">
          {draft.footage.filter((f) => f.kind !== "audio").map((f) => (
            <li key={f.id}>
              <span>{f.source ?? f.id}</span>
              <em>{(f.durationMs / 1000).toFixed(1)} s</em>
              <button onClick={() => (run({ type: "clip.add", footageId: f.id }), onClose())}><Icon n="plus" size={12} /> {t("Add")}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export const HistoryMenu: React.FC<{ hist: HistoryView; onUndo: () => void; onRedo: () => void; onClose: () => void }> = ({ hist, onUndo, onRedo, onClose }) => (
  <div className="ed-menu ed-hist" onPointerDown={(e) => e.stopPropagation()}>
    <div className="ed-hd">
      <h3>{t("History")}</h3>
      <button className="ed-x" onClick={onClose} aria-label={t("Close")}><Icon n="close" size={14} /></button>
    </div>
    <p className="ed-hint">{t("Every change, yours or Claude’s. “Undo” reverts the last one.")}</p>
    <div className="ed-row">
      <button disabled={!hist.undo.length} onClick={onUndo}><Icon n="undo" /> {t("Undo")}</button>
      <button disabled={!hist.redo} onClick={onRedo}><Icon n="redo" /> {t("Redo")}</button>
    </div>
    <ul className="ed-list">
      {[...hist.undo].reverse().map((e, i) => (
        <li key={`${e.at}${i}`}>
          <b className={e.by === "claude" ? "by-claude" : "by-you"}>{e.by === "claude" ? "Claude" : t("you")}</b>
          <span>{e.label}</span>
          <em>{new Date(e.at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}</em>
        </li>
      ))}
      {!hist.undo.length ? <li><span className="ed-note">{t("No changes yet.")}</span></li> : null}
    </ul>
  </div>
);

export const HandoffMenu: React.FC<{ projectId: string; open: boolean; at?: string; onClose: () => void }> = ({ projectId, open, at, onClose }) => {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <div className="ed-menu ed-handoff" onPointerDown={(e) => e.stopPropagation()}>
      <div className="ed-hd">
        <h3>{t("Hand to Claude")}</h3>
        <button className="ed-x" onClick={onClose} aria-label={t("Close")}><Icon n="close" size={14} /></button>
      </div>
      <p className="ed-hint">{t("Claude gets your note and an exact list of what you moved, and finishes around it. What you touched stays yours.")}</p>
      {open || sent ? <p className="ed-ok">{t("Sent")}{at && !sent ? ` ${t("at {time}", { time: new Date(at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) })}` : ""} ✓ {t("Tell Claude in the chat to pick it up.")}</p> : null}
      <textarea rows={4} autoFocus placeholder={t("What should it fix? E.g. “make the transition at 0:06 softer and the element at 0:03 bigger”")} value={text} onChange={(e) => setText(e.target.value)} />
      <button
        className="ed-primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await api.handoff(projectId, text);
            setText("");
            setSent(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Icon n="send" /> {busy ? t("Sending…") : open || sent ? t("Send again") : t("Send")}
      </button>
    </div>
  );
};
