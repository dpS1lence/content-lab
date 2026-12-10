/**
 * The Ideas page, in three parts:
 *   1. What works for you: the creator's profile, learned from their own videos and results (memory/profile.md),
 *      with the evidence it rests on and their own notes, which the engine never rewrites.
 *   2. New ideas: remixes of what worked + experiments from saved references. The local model thinks here,
 *      or Claude in the chat (the app files a request; you tell Claude).
 *   3. The ideas: 👍 / 👎 sort them into piles (taste); "Make this video" sends one to the editor, and once that
 *      video is posted its result shows on the idea.
 */
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { api, ago, compact, store, times, type IdeaRequest, type IdeaView, type Profile, type Ref } from "./api";
import { effortBg, funnelBg } from "./bg";
import { t } from "./i18n";
import { useLab } from "./lab";
import { Busy, Chip } from "./ui";

type Engine = "local" | "claude";
type Pile = "new" | "liked" | "disliked" | "made";

/** Which engine thinks (shared by "learn again" and "come up with ideas"), remembered per browser. */
const useEngine = () => {
  const [engine, setState] = useState<Engine>(store.get("lab.ideaEngine") === "local" ? "local" : "claude");
  return [engine, (e: Engine) => (store.set("lab.ideaEngine", e), setState(e))] as const;
};

export const IdeasPage = () => {
  const { rev, status } = useLab();
  const [engine, setEngine] = useEngine();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ideas, setIdeas] = useState<IdeaView[] | null>(null);
  const [pending, setPending] = useState<IdeaRequest | null>(null);
  useEffect(() => void api.profile().then(setProfile).catch(() => {}), [rev]);
  useEffect(() => void api.ideas().then(setIdeas), [rev]);
  useEffect(() => void api.requests().then((xs) => setPending(xs.at(-1) ?? null)), [rev]);

  return (
    <main className="page">
      <ProfileCard p={profile} engine={engine} pending={pending?.kind === "profile" ? pending : null} onPending={setPending} />
      <Composer engine={engine} setEngine={setEngine} localOk={!!status?.llm.ok} localModel={status?.llm.model ?? null} pending={pending && pending.kind !== "profile" ? pending : null} onPending={setPending} />
      <Piles ideas={ideas} />
    </main>
  );
};

/** What Claude needs to hear in the chat, and a way to cancel. */
const Waiting = ({ r, line }: { r: IdeaRequest; line: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="waiting">
      <span className="spin" />
      <div className="grow">
        <b>{t("The request is waiting for Claude")}</b>
        <p className="muted small">{t("Asked {when}. Tell Claude in the chat (or paste this):", { when: ago(r.created) })}</p>
        <div className="copy">
          <code>{line}</code>
          <button
            onClick={async () => {
              await navigator.clipboard.writeText(line);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
          >
            {copied ? t("Copied ✓") : t("Copy")}
          </button>
        </div>
      </div>
      <button className="link muted" onClick={() => api.cancelRequest(r.id)}>{t("Cancel")}</button>
    </div>
  );
};

/** A [ref] in the profile: the video it points to, with its result. */
const RefPill = ({ id, r }: { id: string; r?: Ref }) => {
  if (!r) return <span className="ref muted">{id}</span>;
  const label = (
    <>
      {r.x != null ? <b>{times(r.x)}</b> : null}
      <span>{r.title.length > 34 ? `${r.title.slice(0, 33)}…` : r.title}</span>
    </>
  );
  return r.url ? (
    <a className={`ref ${r.x != null && r.x >= 1.5 ? "win" : r.x != null && r.x < 0.67 ? "flop" : ""}`} href={r.url} target="_blank" rel="noreferrer" title={r.title}>{label}</a>
  ) : (
    <span className="ref" title={r.title}>{label}</span>
  );
};

/** "**bold** text [video:x] [post:y]" → text with evidence pills. */
const Line = ({ text, refs }: { text: string; refs: Record<string, Ref> }) => {
  const parts = text.split(/(\[[^\]]+\])/g);
  return (
    <>
      {parts.map((s, i) => {
        const m = s.match(/^\[([^\]]+)\]$/);
        if (m) {
          const ids = m[1].split(/[,;]\s*/).map((x) => x.trim());
          return ids.every((x) => refs[x] || /^(video|post):/.test(x)) ? (
            <Fragment key={i}>{ids.map((x) => <RefPill key={x} id={x} r={refs[x]} />)}</Fragment>
          ) : (
            <Fragment key={i}>{s}</Fragment>
          );
        }
        return <Fragment key={i}>{s.split(/(\*\*[^*]+\*\*)/g).map((b, j) => (b.startsWith("**") ? <b key={j}>{b.slice(2, -2)}</b> : b))}</Fragment>;
      })}
    </>
  );
};

/** The profile's sections (everything but the creator's notes), parsed from the markdown. */
const sections = (md: string) =>
  md
    .split(/\n(?=## )/)
    .slice(1)
    .map((sec) => {
      const [head, ...rest] = sec.split("\n");
      return { title: head.replace(/^## /, "").trim(), items: rest.filter((l) => /^\s*-\s+/.test(l)).map((l) => l.replace(/^\s*-\s+/, "")) };
    });

const ProfileCard = ({ p, engine, pending, onPending }: { p: Profile | null; engine: Engine; pending: IdeaRequest | null; onPending: (r: IdeaRequest) => void }) => {
  const { status } = useLab();
  const [open, setOpen] = useState(store.get("lab.profileOpen") !== "0");
  const [notes, setNotes] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => void (p && notes === null && setNotes(p.notes)), [p, notes]);
  const toggle = () => (store.set("lab.profileOpen", open ? "0" : "1"), setOpen(!open));
  if (!p) return <section className="composer-card profile"><p className="muted">{t("Loading…")}</p></section>;

  const notesTitle = t("Your notes");
  const secs = sections(p.md).filter((s) => s.title !== notesTitle);
  const b = p.baseline;
  const canLocal = !!status?.llm.ok;
  const learn = async () => {
    const r = await api.learn(engine === "local" && canLocal ? "local" : "claude");
    if ("request" in r) onPending(r.request);
  };

  return (
    <section className="composer-card profile">
      <div className="row wrap">
        <h1 className="clickable" onClick={toggle}>{t("What works for you")} <span className="muted caret">{open ? "▾" : "▸"}</span></h1>
        <div className="grow" />
        {p.state.builtAt ? <span className="muted small">{t("Learned {when}", { when: ago(p.state.builtAt) })}</span> : null}
        <Busy className={p.state.stale ? "primary" : ""} busyText={t("Learning…")} onClick={learn}>
          {p.state.exists ? t("Learn again") : t("Learn from my videos")}
        </Busy>
      </div>

      <div className="facts">
        {p.account ? <span><b>@{p.account.username}</b>{p.account.followers ? ` · ${t("{n} followers", { n: compact(p.account.followers) })}` : ""}</span> : null}
        <span>{t("{n} videos", { n: p.videos })}</span>
        {b ? (
          <span title={t("The median of your last {n} posts. Every result is compared with it.", { n: b.posts })}>
            {t("usually {n} views", { n: compact(b.views) })}{b.watchPct != null ? ` · ${t("{n}% watched", { n: b.watchPct })}` : ""}
          </span>
        ) : (
          <span className="warnline">{t("No results yet: connect Instagram in Videos → Results, then ideas learn from your numbers.")}</span>
        )}
        {p.winners.length ? (
          <span className="winners">
            {t("Best:")} {p.winners.map((w) => <RefPill key={w.ref} id={w.ref} r={{ title: w.title, x: w.x, url: w.url ?? null }} />)}
          </span>
        ) : null}
      </div>

      {p.state.stale && p.state.exists ? <p className="hint">{t("There are new videos or results since this was learned. “Learn again” updates it.")}</p> : null}
      {pending ? <Waiting r={pending} line={t("Update what works for me in labs")} /> : null}

      {open ? (
        <>
          {secs.length ? (
            <div className="psecs">
              {secs.map((s) => (
                <div key={s.title} className="psec">
                  <h3>{s.title}</h3>
                  <ul>{s.items.map((x, i) => <li key={i}><Line text={x} refs={p.refs} /></li>)}</ul>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">
              {p.videos
                ? t("Nothing learned yet. “Learn from my videos” reads your {n} videos and their results and writes down what works for you.", { n: p.videos })
                : t("No videos yet. Make some in the Videos tab (or connect Instagram there), save references you like, and this fills in.")}
            </p>
          )}
          <label className="notes">
            <span>{notesTitle}</span>
            <textarea
              rows={3}
              value={notes ?? ""}
              placeholder={t("Your own rules, read before anything else and never rewritten: who you can film, where, what you never do, what you want more of.")}
              onChange={(e) => (setNotes(e.target.value), setSaved(false))}
            />
          </label>
          {notes !== null && notes !== p.notes ? (
            <div className="row">
              <div className="grow" />
              {saved ? <span className="muted small">{t("Saved ✓")}</span> : null}
              <Busy onClick={() => api.saveNotes(notes).then(() => setSaved(true))}>{t("Save notes")}</Busy>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
};

const Composer = (o: { engine: Engine; setEngine: (e: Engine) => void; localOk: boolean; localModel: string | null; pending: IdeaRequest | null; onPending: (r: IdeaRequest) => void }) => {
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState(6);
  const [funnel, setFunnel] = useState("");
  const [wild, setWild] = useState(0.3);
  const generate = async () => {
    const r = await api.generate({ count, topic: topic || undefined, funnel: funnel || undefined, wild, engine: o.engine });
    if (!Array.isArray(r)) o.onPending(r.request);
  };
  const remixes = count - Math.round(count * wild);
  return (
    <section className="composer-card">
      <h1>{t("New ideas")}</h1>
      <p className="muted">{t("Remixes of what worked for you, and experiments borrowed from your saved references. Only things you can film.")}</p>
      <div className="segmented" role="radiogroup" aria-label={t("Who comes up with the ideas")}>
        <button role="radio" aria-checked={o.engine === "claude"} className={o.engine === "claude" ? "on" : ""} onClick={() => o.setEngine("claude")}>
          <b>{t("Claude in the chat")}</b>
          <span>{t("best ideas · tell Claude in the chat")}</span>
        </button>
        <button role="radio" aria-checked={o.engine === "local"} className={o.engine === "local" ? "on" : ""} onClick={() => o.setEngine("local")}>
          <b>{t("Local model")}</b>
          <span>{o.localOk ? o.localModel : t("not running")} · {t("here, ~1-2 min")}</span>
        </button>
      </div>
      <input value={topic} placeholder={t("Topic or angle (optional): an event coming up, a question your customers ask, a season…")} onChange={(e) => setTopic(e.target.value)} />
      <div className="row wrap">
        <label className="inline-label">{t("How many")}
          <select value={count} onChange={(e) => setCount(Number(e.target.value))}>{[3, 6, 9].map((n) => <option key={n}>{n}</option>)}</select>
        </label>
        <label className="inline-label">{t("Goal")}
          <select value={funnel} onChange={(e) => setFunnel(e.target.value)}>
            <option value="">{t("Mixed")}</option><option value="tofu">{funnelBg("tofu")}</option><option value="mofu">{funnelBg("mofu")}</option><option value="bofu">{funnelBg("bofu")}</option>
          </select>
        </label>
        <label className="inline-label slider" title={t("{a} remixes of what worked, {b} experiments", { a: remixes, b: count - remixes })}>
          {t("Remix")}
          <input type="range" min="0" max="1" step="0.1" value={wild} onChange={(e) => setWild(Number(e.target.value))} />
          {t("Experiment")}
        </label>
        <span className="muted small">{t("{a} remixes · {b} experiments", { a: remixes, b: count - remixes })}</span>
        <div className="grow" />
        <Busy className="primary big" disabled={o.engine === "local" && !o.localOk} busyText={o.engine === "claude" ? t("Sending…") : t("Thinking… (~1-2 min)")} onClick={generate}>
          {t("Come up with ideas")}
        </Busy>
      </div>
      {o.pending ? <Waiting r={o.pending} line={t("Come up with the ideas from labs")} /> : null}
    </section>
  );
};

const Piles = ({ ideas }: { ideas: IdeaView[] | null }) => {
  const [pile, setPile] = useState<Pile>("new");
  const all = ideas ?? [];
  const byVote = (a: IdeaView, b: IdeaView) => (b.votedAt ?? "").localeCompare(a.votedAt ?? "");
  const piles: Record<Pile, IdeaView[]> = {
    new: all.filter((i) => !i.vote && !i.videoId),
    liked: all.filter((i) => i.vote === 1 && !i.videoId).sort(byVote),
    made: all.filter((i) => i.videoId),
    disliked: all.filter((i) => i.vote === -1 && !i.videoId).sort(byVote),
  };
  const shown = piles[pile];
  const batches = new Map<string, IdeaView[]>();
  for (const i of shown) batches.set(i.batch, [...(batches.get(i.batch) ?? []), i]);
  const empty: Record<Pile, string> = {
    new: t("No new ideas. Press “Come up with ideas”."),
    liked: t("Nothing liked yet. 👍 on an idea moves it here."),
    made: t("No videos made from ideas yet. “Make this video” on an idea starts one."),
    disliked: t("Nothing disliked yet. 👎 on an idea moves it here."),
  };
  const tab = (k: Pile, label: ReactNode, cls = "") => (
    <button className={`${pile === k ? "on" : ""} ${cls}`} onClick={() => setPile(k)}>{label} <span>{piles[k].length}</span></button>
  );
  return (
    <>
      <nav className="piles" aria-label={t("Idea piles")}>
        {tab("new", t("New"))}
        {tab("liked", t("👍 Liked"), "liked")}
        {tab("made", t("🎬 Made"))}
        {tab("disliked", t("👎 Disliked"), "disliked")}
      </nav>
      {ideas === null ? (
        <p className="muted center">{t("Loading…")}</p>
      ) : !shown.length ? (
        <p className="muted center">{empty[pile]}</p>
      ) : pile === "new" ? (
        [...batches.entries()].map(([batch, xs]) => (
          <section key={batch} className="batch">
            <h3 className="muted small">{ago(batch)}{xs[0].engine === "claude" ? t(" · from Claude") : xs[0].engine ? ` · ${xs[0].engine}` : ""}</h3>
            <div className="ideas">{xs.map((i) => <IdeaCard key={i.id} i={i} />)}</div>
          </section>
        ))
      ) : (
        <div className="ideas">{shown.map((i) => <IdeaCard key={i.id} i={i} />)}</div>
      )}
    </>
  );
};

/** One idea: what it is, what to film, what it builds on, and (once made and posted) how it did. */
const IdeaCard = ({ i }: { i: IdeaView }) => {
  const { go } = useLab();
  const [leaving, setLeaving] = useState(false);
  const voteTo = async (v: 1 | -1 | 0) => {
    setLeaving(true); // fade out while the vote saves; the live update then moves it to its pile
    await api.vote(i.id, v).catch(() => setLeaving(false));
  };
  const r = i.result;
  const known = i.basis.filter((b) => b.title);
  return (
    <article className={`idea ${i.vote === 1 && !i.videoId ? "up" : i.vote === -1 ? "down" : ""} ${leaving ? "leaving" : ""}`}>
      <div className="chips">
        <Chip tone={i.bet}>{i.bet === "experiment" ? t("🧪 experiment") : t("↻ remix")}</Chip>
        <Chip>{funnelBg(i.funnel)}</Chip>
        <Chip>{effortBg(i.effort)}</Chip>
        {i.format ? <Chip tone="format">{i.format}</Chip> : null}
      </div>
      <h3>{i.title}</h3>
      <p className="hook"><b>{t("Hook:")}</b> {i.hook}</p>
      <p>{i.concept}</p>
      {i.shots?.length ? (
        <ol className="shots">{i.shots.map((s, n) => <li key={n}>{s}</li>)}</ol>
      ) : i.grabber ? (
        <p className="muted"><b>{t("Grabs attention:")}</b> {i.grabber}</p>
      ) : null}
      {known.length ? (
        <div className="basis">
          <span className="muted small">{i.bet === "experiment" ? t("Borrowed from") : t("Builds on")}</span>
          {known.map((b) => <RefPill key={b.ref} id={b.ref} r={{ title: b.title!, x: b.x, url: b.url }} />)}
        </div>
      ) : null}
      {i.why ? <p className="why">{i.why}</p> : null}
      {r ? (
        <p className={`result ${r.verdict ?? ""}`}>
          {r.x != null
            ? t("Posted: {views} views, {x} your usual", { views: compact(r.views ?? 0), x: times(r.x) })
            : r.verdict === "early"
              ? t("Posted: the numbers are still coming in")
              : r.posted
                ? t("Posted")
                : t("In the editor, not posted yet")}
          {r.url ? <> · <a href={r.url} target="_blank" rel="noreferrer">{t("Open post")}</a></> : null}
        </p>
      ) : null}
      <div className="idea-actions">
        {i.videoId ? null : i.vote ? (
          <>
            <button className="vote" title={i.vote === 1 ? t("Move to disliked") : t("Move to liked")} onClick={() => voteTo(i.vote === 1 ? -1 : 1)}>
              {i.vote === 1 ? t("👎 I don’t like it") : t("👍 I like it")}
            </button>
            <button className="link muted" title={t("Back to new (no vote)")} onClick={() => voteTo(0)}>{t("↩ Undo")}</button>
          </>
        ) : (
          <>
            <button className="vote" title={t("Like: more of these")} onClick={() => voteTo(1)}>👍</button>
            <button className="vote" title={t("Dislike: fewer of these")} onClick={() => voteTo(-1)}>👎</button>
          </>
        )}
        {i.videoId ? null : <button className="link muted" onClick={() => api.removeIdea(i.id)}>{t("Remove")}</button>}
        <div className="grow" />
        {i.videoId ? (
          <a className="btn" href={`#/video/v/${encodeURIComponent(i.videoId)}`}>{t("Open the video →")}</a>
        ) : i.vote !== -1 ? (
          <Busy className="primary" busyText={t("Creating…")} onClick={async () => { const v = await api.makeVideo(i.id); go(`#/video/v/${encodeURIComponent(v.id)}`); }}>
            {t("Make this video →")}
          </Busy>
        ) : null}
      </div>
    </article>
  );
};
