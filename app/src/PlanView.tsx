/** One plan: storyboard frames, the shoot day, the script, and results after posting (which teach the idea engine). */
import { useEffect, useMemo, useState } from "react";
import { ANGLES, MOVES, SHOT_SIZES, STATUSES, type Stats } from "../../src/types.ts";
import { api, frameUrl, store, type Job, type Plan, type PlanDetail, type Shot } from "./api";
import { useLab } from "./lab";
import { angleBg, funnelBg, lensBg, moveBg, platformBg, sizeBg, statusBg, techBg } from "./bg";
import { t } from "./i18n";
import { Busy, Chip, DrawPicker, useDrawPrefs } from "./ui";

const TABS = ["storyboard", "shoot", "script", "results"] as const;
const tabLabel = (k: (typeof TABS)[number]) => ({ storyboard: t("Storyboard"), shoot: t("Shoot day"), script: t("Script"), results: t("Results") })[k];
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const fmt = (s: number) => `${Math.round(s * 10) / 10}s`;

export const PlanView = ({ id }: { id: string }) => {
  const { rev, go } = useLab();
  const [d, setD] = useState<PlanDetail | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number]>(TABS.find((k) => k === store.get("lab.tab")) ?? "storyboard");
  const [editing, setEditing] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState("");
  const prefs = useDrawPrefs();

  useEffect(() => {
    api.plan(id).then(setD, (e) => setErr(e.message));
  }, [id, rev]);
  useEffect(() => store.set("lab.tab", tab), [tab]);

  if (err) return <main className="page"><p className="error">{err}</p><a href="#/">{t("← All plans")}</a></main>;
  if (!d) return <main className="page"><p className="muted center">{t("Loading…")}</p></main>;
  const p = d.plan;

  /** Optimistic edit + save. */
  const save = async (mut: (x: Plan) => void) => {
    const next = clone(p);
    mut(next);
    setD({ ...d, plan: next });
    await api.savePlan(next);
  };
  const copy = async (text: string, what: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(what);
    setTimeout(() => setCopied(""), 1800);
  };
  const drawing = d.jobs.length;
  const starts = p.shots.reduce<number[]>((acc, s, i) => [...acc, (acc[i - 1] ?? 0) + (p.shots[i - 1]?.seconds ?? 0)], []);
  const total = p.shots.reduce((sum, s) => sum + s.seconds, 0);

  return (
    <>
    <div className="pagebar">
      <a className="back" href="#/" title={t("Plans")} aria-label={t("Plans")}>←</a>
      <Inline className="ptitle" value={p.title} onSave={(v) => save((x) => void (x.title = v))} />
      <nav className="seg">
        {TABS.map((k) => <button key={k} className={k === tab ? "on" : ""} onClick={() => setTab(k)}>{tabLabel(k)}</button>)}
      </nav>
    </div>
    <main className="page wide">
      <div className="plan-head">
        <Inline className="logline" value={p.logline} multiline onSave={(v) => save((x) => void (x.logline = v))} />
        <div className="chips">
          <select className={`chip-select ${p.status}`} value={p.status} onChange={(e) => save((x) => void (x.status = e.target.value as Plan["status"]))}>
            {STATUSES.map((s) => <option key={s} value={s}>{statusBg(s)}</option>)}
          </select>
          <select className="chip-select" value={p.funnel} onChange={(e) => save((x) => void (x.funnel = e.target.value as Plan["funnel"]))}>
            {["tofu", "mofu", "bofu"].map((s) => <option key={s} value={s}>{funnelBg(s)}</option>)}
          </select>
          <Chip>{t("{n} shots · {time}", { n: p.shots.length, time: fmt(total) })}</Chip>
          {p.style ? <Chip>{p.style}</Chip> : null}
          {p.engine ? <span className="muted small">{t("planned by {llm}", { llm: p.engine.llm })}</span> : null}
        </div>
      </div>

      <div className="toolbar">
        <div className="revise">
          <input value={note} placeholder={t("Change something… e.g. “funnier fall”, “only one location”, “add a dog”")} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && note.trim() && (document.querySelector(".revise button") as HTMLButtonElement)?.click()} />
          <Busy className="primary" disabled={!note.trim()} busyText={t("Revising…")} onClick={async () => { await api.revise(p.id, note, prefs.provider, prefs.style); setNote(""); }}>
            {t("Revise")}
          </Busy>
        </div>
        <div className="row">
          <DrawPicker prefs={prefs} compact />
          <Busy busyText={t("Queued")} onClick={() => api.draw(p.id, { provider: prefs.provider, style: prefs.style })}>{t("Redraw all")}</Busy>
          <details className="more">
            <summary>{t("More ▾")}</summary>
            <div className="menu">
              <button onClick={() => copy(d.markdown, t("Shot list copied"))}>{t("Copy shot list")}</button>
              <button onClick={() => copy(t("Work on content plan {id}", { id: p.id }), t("Paste this into a new Claude chat"))}>{t("Ask Claude to improve it")}</button>
              <button onClick={() => window.print()}>{t("Print storyboard")}</button>
              <Busy busyText={t("Sending…")} onClick={async () => { const v = await api.toVideoLab(p.id); go(`#/video/${encodeURIComponent(v.id)}`); }}>{t("Send to editing")}</Busy>
              <Busy className="danger" onClick={async () => { if (confirm(t("Move “{title}” to the trash?", { title: p.title }))) { await api.deletePlan(p.id); go("#/"); } }}>{t("Move to trash")}</Busy>
            </div>
          </details>
        </div>
      </div>
      {copied ? <div className="toast">{copied}</div> : null}
      {drawing ? <p className="drawing-note"><span className="spin" /> {t(drawing > 1 ? "Drawing {n} shots with {provider}… they appear when ready." : "Drawing {n} shot with {provider}… they appear when ready.", { n: drawing, provider: d.jobs[0].provider })}</p> : null}

      {tab === "storyboard" ? (
        <>
          <div className="hookbar">
            <div><b>{t("Hook · 0–2 s")}</b><Inline value={p.hook} multiline onSave={(v) => save((x) => void (x.hook = v))} /></div>
            {p.attention.length ? <div><b>{t("Attention grabbers")}</b><ul>{p.attention.map((a, i) => <li key={i}>{a}</li>)}</ul></div> : null}
          </div>
          <section className="board">
            {p.shots.map((s, i) => (
              <FrameCard key={s.id} plan={p} shot={s} n={i + 1} start={starts[i]} job={d.jobs.find((j) => j.shotId === s.id)}
                onEdit={() => setEditing(s.id)}
                onPick={(file) => save((x) => void (x.shots[i].pick = file))}
                onRedraw={() => api.draw(p.id, { shotIds: [s.id], provider: prefs.provider, style: prefs.style })}
              />
            ))}
            <button className="add-shot" onClick={() => api.addShot(p.id)}>{t("＋ Add shot")}</button>
          </section>
          <details className="idea-src"><summary>{t("Original idea")}</summary><p>{p.idea}</p></details>
        </>
      ) : tab === "shoot" ? (
        <ShootDay d={d} />
      ) : tab === "script" ? (
        <Script p={p} starts={starts} />
      ) : (
        <Results p={p} save={save} />
      )}

      {editing ? (
        <ShotEditor
          shot={p.shots.find((s) => s.id === editing)!}
          index={p.shots.findIndex((s) => s.id === editing)}
          count={p.shots.length}
          locations={p.locations}
          onClose={() => setEditing(null)}
          onSave={(s) => save((x) => void (x.shots[x.shots.findIndex((y) => y.id === s.id)] = s)).then(() => setEditing(null))}
          onMove={(dir) => save((x) => { const i = x.shots.findIndex((y) => y.id === editing); const [s] = x.shots.splice(i, 1); x.shots.splice(Math.max(0, Math.min(x.shots.length, i + dir)), 0, s); })}
          onDelete={() => save((x) => void (x.shots = x.shots.filter((y) => y.id !== editing))).then(() => setEditing(null))}
          onRedraw={(s) => save((x) => void (x.shots[x.shots.findIndex((y) => y.id === s.id)] = s)).then(() => api.draw(p.id, { shotIds: [s.id], provider: prefs.provider, style: prefs.style }))}
        />
      ) : null}
    </main>
    </>
  );
};

const FrameCard = ({ plan, shot: s, n, start, job, onEdit, onPick, onRedraw }: { plan: Plan; shot: Shot; n: number; start: number; job?: Job; onEdit: () => void; onPick: (f: string) => void; onRedraw: () => Promise<unknown> }) => {
  const idx = Math.max(0, s.frames.findIndex((f) => f.file === s.pick));
  const frame = s.frames[idx];
  const cycle = (dir: number) => s.frames.length > 1 && onPick(s.frames[(idx + dir + s.frames.length) % s.frames.length].file);
  return (
    <article className="frame">
      <div className="img" onClick={onEdit}>
        {frame ? <img src={frameUrl(plan.id, frame.file)} alt={s.visual} loading="lazy" /> : null}
        <span className="n">{n}</span>
        <span className="t">{fmt(start)}–{fmt(start + s.seconds)}</span>
        {job ? <span className="overlay"><span className="spin" /> {job.state === "drawing" ? t("Drawing…") : t("Queued")}</span> : null}
        {s.frames.length > 1 ? (
          <span className="cycle" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => cycle(-1)}>‹</button>
            <small>{idx + 1}/{s.frames.length}</small>
            <button onClick={() => cycle(1)}>›</button>
          </span>
        ) : null}
      </div>
      <div className="body">
        <div className="beat"><b>{s.beat}</b><span className="tech">{techBg(s)}</span></div>
        <p className="action">{s.action}</p>
        {s.dialogue ? <p className="say">„{s.dialogue}“</p> : null}
        {s.onScreenText ? <p className="ost">{s.onScreenText}</p> : null}
        {s.sound ? <p className="muted small">♪ {s.sound}</p> : null}
        <div className="frame-actions">
          <button className="link" onClick={onEdit}>{t("Edit")}</button>
          <Busy className="link" busyText={t("Queued")} onClick={onRedraw}>{t("↻ Redraw")}</Busy>
          <span className="muted small">@{s.location}</span>
        </div>
      </div>
    </article>
  );
};

const ShotEditor = ({ shot, index, count, locations, onClose, onSave, onMove, onDelete, onRedraw }: {
  shot: Shot; index: number; count: number; locations: string[];
  onClose: () => void; onSave: (s: Shot) => Promise<unknown>; onMove: (dir: number) => void; onDelete: () => Promise<unknown>; onRedraw: (s: Shot) => Promise<unknown>;
}) => {
  const [s, setS] = useState(shot);
  const set = <K extends keyof Shot>(k: K, v: Shot[K]) => setS({ ...s, [k]: v });
  const text = (k: keyof Shot, label: string, rows = 1, hint?: string) => (
    <label className={rows > 1 ? "full" : ""}>
      <span>{label}{hint ? <em> · {hint}</em> : null}</span>
      {rows > 1 ? <textarea rows={rows} value={String(s[k] ?? "")} onChange={(e) => set(k, e.target.value as never)} /> : <input value={String(s[k] ?? "")} onChange={(e) => set(k, e.target.value as never)} />}
    </label>
  );
  const pick = (k: keyof Shot, label: string, opts: readonly string[], name: (v: string) => string = (v) => v) => (
    <label>
      <span>{label}</span>
      <select value={String(s[k])} onChange={(e) => set(k, e.target.value as never)}>
        {[...new Set([...opts, String(s[k])])].map((o) => <option key={o} value={o}>{name(o)}</option>)}
      </select>
    </label>
  );
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{t("Shot {n}", { n: index + 1 })}</h2>
          <div className="row">
            <button disabled={index === 0} onClick={() => onMove(-1)}>{t("← Earlier")}</button>
            <button disabled={index === count - 1} onClick={() => onMove(1)}>{t("Later →")}</button>
            <button onClick={onClose}>✕</button>
          </div>
        </div>
        <div className="form">
          {text("beat", t("Beat"))}
          <label><span>{t("Seconds")}</span><input type="number" step="0.5" min="0.5" value={s.seconds} onChange={(e) => set("seconds", Number(e.target.value))} /></label>
          {pick("size", t("Shot size"), SHOT_SIZES, sizeBg)}
          {pick("angle", t("Angle"), ANGLES, angleBg)}
          {pick("move", t("Camera movement"), MOVES, moveBg)}
          {pick("lens", t("Phone lens"), ["0.5x", "1x", "2x", "3x", "selfie"], lensBg)}
          <label>
            <span>{t("Location")}</span>
            <input list="locs" value={s.location} onChange={(e) => set("location", e.target.value)} />
            <datalist id="locs">{locations.map((l) => <option key={l} value={l} />)}</datalist>
          </label>
          {text("subject", t("Who / what"))}
          {text("action", t("Action"), 2)}
          {text("dialogue", t("Dialogue / voice-over"), 2)}
          {text("onScreenText", t("On-screen text"))}
          {text("sound", t("Sound"))}
          {text("transition", t("Transition"))}
          {text("direction", t("Direction"), 2, t("for the actor / camera operator"))}
          {text("visual", t("Sketch description"), 2, t("write it in English: image models understand it best"))}
        </div>
        <div className="sheet-foot">
          <Busy className="danger" onClick={async () => { if (confirm(t("Delete this shot?"))) await onDelete(); }}>{t("Delete shot")}</Busy>
          <div className="grow" />
          <Busy onClick={() => onRedraw(s).then(onClose)} busyText={t("Saving…")}>{t("Save + redraw")}</Busy>
          <Busy className="primary" onClick={() => onSave(s)}>{t("Save")}</Busy>
        </div>
      </div>
    </div>
  );
};

const Checklist = ({ id, title, items }: { id: string; title: string; items: string[] }) => {
  const key = `lab.check.${id}.${title}`;
  const [done, setDone] = useState<string[]>(() => JSON.parse(store.get(key) ?? "[]"));
  const toggle = (x: string) => {
    const next = done.includes(x) ? done.filter((y) => y !== x) : [...done, x];
    setDone(next);
    store.set(key, JSON.stringify(next));
  };
  if (!items.length) return null;
  return (
    <div className="card">
      <h2>{title}</h2>
      <ul className="checks">
        {items.map((x) => (
          <li key={x} className={done.includes(x) ? "done" : ""} onClick={() => toggle(x)}>
            <span className="box">{done.includes(x) ? "✓" : ""}</span>
            {x}
          </li>
        ))}
      </ul>
    </div>
  );
};

const ShootDay = ({ d }: { d: PlanDetail }) => {
  const p = d.plan;
  return (
    <section className="shoot">
      <div className="card span2">
        <h2>{t("Shooting order")} <em className="muted">· {t("by location, wide to close, so you set up each location once")}</em></h2>
        {d.order.map((g, gi) => (
          <div key={g.location} className="setup">
            <h3>{gi + 1}. {g.location} <span className="muted small">· {t(g.shots.length > 1 ? "{n} shots, {time} on screen" : "{n} shot, {time} on screen", { n: g.shots.length, time: fmt(g.seconds) })}</span></h3>
            {g.shots.map(({ shot: s, n }) => (
              <div key={s.id} className="setup-shot">
                {s.pick ? <img src={frameUrl(p.id, s.pick)} alt="" /> : <span className="thumb" />}
                <div>
                  <b>#{n} {s.beat}</b> <span className="tech">{techBg(s)} · {fmt(s.seconds)}</span>
                  <p>{s.action}</p>
                  {s.dialogue ? <p className="say">„{s.dialogue}“</p> : null}
                  {s.direction ? <p className="muted small">🎬 {s.direction}</p> : null}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
      <Checklist id={p.id} title={t("Cast and wardrobe")} items={p.cast.map((c) => `${c.name}: ${c.role}${c.wardrobe ? t(" · wardrobe: {w}", { w: c.wardrobe }) : ""}`)} />
      <Checklist id={p.id} title={t("Props")} items={p.props} />
      <Checklist id={p.id} title={t("Gear")} items={p.gear} />
      <Checklist id={p.id} title={t("What could go wrong")} items={p.risks} />
    </section>
  );
};

const Script = ({ p, starts }: { p: Plan; starts: number[] }) => (
  <section className="card">
    <h2>{t("Script")}</h2>
    <table className="script">
      <thead><tr><th>{t("Time")}</th><th>{t("Picture")}</th><th>{t("Spoken")}</th><th>{t("On screen")}</th></tr></thead>
      <tbody>
        {p.shots.map((s, i) => (
          <tr key={s.id}>
            <td className="tech">{fmt(starts[i])}</td>
            <td><b>{s.beat}.</b> {s.action} <span className="tech">({sizeBg(s.size)}, {moveBg(s.move)})</span></td>
            <td className="say">{s.dialogue}</td>
            <td>{s.onScreenText}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <h2>{t("Post caption")}</h2>
    <p className="caption">{p.caption}<br />{p.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")}</p>
  </section>
);

const nums = (): [keyof Stats, string][] => [["views", t("Views")], ["likes", t("Likes")], ["comments", t("Comments")], ["shares", t("Shares")], ["saves", t("Saves")], ["follows", t("New followers")], ["hold3sPct", t("Still watching after 3 s (%)")], ["avgWatchPct", t("Average watched (%)")]];

const Results = ({ p, save }: { p: Plan; save: (mut: (x: Plan) => void) => Promise<void> }) => {
  const [s, setS] = useState<Stats>(p.stats ?? {});
  const [rating, setRating] = useState(p.rating ?? 0);
  const dirty = useMemo(() => JSON.stringify(s) !== JSON.stringify(p.stats ?? {}) || rating !== (p.rating ?? 0), [s, rating, p]);
  return (
    <section className="card results">
      <h2>{t("After posting")}</h2>
      <p className="muted">{t("Numbers from your TikTok/Instagram analytics after ~48 h. The idea engine ranks past videos by them and leans toward what works.")}</p>
      <div className="form">
        <label><span>{t("Platform")}</span><select value={s.platform ?? ""} onChange={(e) => setS({ ...s, platform: e.target.value })}><option value="">–</option>{["tiktok", "instagram", "youtube", "facebook"].map((x) => <option key={x} value={x}>{platformBg(x)}</option>)}</select></label>
        <label><span>{t("Link")}</span><input value={s.url ?? ""} onChange={(e) => setS({ ...s, url: e.target.value })} /></label>
        {nums().map(([k, label]) => (
          <label key={k}><span>{label}</span><input type="number" min="0" value={(s[k] as number | undefined) ?? ""} onChange={(e) => setS({ ...s, [k]: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>
        ))}
        <label className="full"><span>{t("What worked and what didn't (in your words)")}</span><textarea rows={3} value={s.note ?? ""} onChange={(e) => setS({ ...s, note: e.target.value })} /></label>
        <label><span>{t("Your rating")}</span>
          <span className="stars">{[1, 2, 3, 4, 5].map((n) => <button key={n} className={n <= rating ? "on" : ""} onClick={() => setRating(n === rating ? 0 : n)}>★</button>)}</span>
        </label>
      </div>
      <div className="row">
        <div className="grow" />
        <Busy className="primary" disabled={!dirty} onClick={() => save((x) => { x.stats = { ...s, postedAt: s.postedAt ?? new Date().toISOString() }; x.rating = rating || undefined; if (s.views) x.status = "posted"; })}>{t("Save results")}</Busy>
      </div>
    </section>
  );
};

/** Click-to-edit text that saves on blur. */
const Inline = ({ value, onSave, className, multiline }: { value: string; onSave: (v: string) => unknown; className?: string; multiline?: boolean }) => {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => v.trim() !== value && onSave(v.trim());
  return multiline ? (
    <textarea className={`inline ${className ?? ""}`} rows={Math.max(1, Math.ceil(v.length / 90))} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} />
  ) : (
    <input className={`inline ${className ?? ""}`} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
  );
};
