/**
 * Idea engine. Two ways to think: the local model (here, ~1-2 min) or Claude in the chat (the app files a request,
 * you tell Claude, the ideas appear here). New ideas sit in a stack; 👍 / 👎 moves them to the Liked / Disliked piles,
 * where you can change your mind any time. Every vote teaches the engine.
 */
import { useEffect, useState } from "react";
import { api, ago, store, type Idea, type IdeaRequest } from "./api";
import { effortBg, funnelBg } from "./bg";
import { t } from "./i18n";
import { useLab } from "./lab";
import { Busy, Chip, useDrawPrefs } from "./ui";

type Engine = "local" | "claude";
type Pile = "new" | "liked" | "disliked";

export const IdeasPage = () => {
  const { rev, status } = useLab();
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [pending, setPending] = useState<IdeaRequest | null>(null);
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState(6);
  const [funnel, setFunnel] = useState("");
  const [wild, setWild] = useState(0.3);
  const [engine, setEngineState] = useState<Engine>(store.get("lab.ideaEngine") === "claude" ? "claude" : "local");
  const [pile, setPile] = useState<Pile>("new");
  const [learnings, setLearnings] = useState<string | null>(null);
  const [showLearn, setShowLearn] = useState(false);
  const [copied, setCopied] = useState(false);
  const chatLine = t("Come up with the ideas from labs"); // what the user tells Claude in the chat

  const setEngine = (e: Engine) => (store.set("lab.ideaEngine", e), setEngineState(e));
  useEffect(() => void api.ideas().then(setIdeas), [rev]);
  useEffect(() => void api.requests().then((xs) => setPending(xs.at(-1) ?? null)), [rev]);
  useEffect(() => void api.learnings().then((r) => setLearnings(r.md)), [rev]);

  const m = status?.memory;
  const all = ideas ?? [];
  const piles: Record<Pile, Idea[]> = {
    new: all.filter((i) => !i.vote),
    liked: all.filter((i) => i.vote === 1).sort((a, b) => (b.votedAt ?? "").localeCompare(a.votedAt ?? "")),
    disliked: all.filter((i) => i.vote === -1).sort((a, b) => (b.votedAt ?? "").localeCompare(a.votedAt ?? "")),
  };
  const shown = piles[pile];
  const batches = new Map<string, Idea[]>();
  for (const i of shown) batches.set(i.batch, [...(batches.get(i.batch) ?? []), i]);

  const generate = async () => {
    const r = await api.generate({ count, topic: topic || undefined, funnel: funnel || undefined, wild, engine });
    if (!Array.isArray(r)) setPending(r.request);
    setPile("new");
  };
  const copyLine = async () => {
    await navigator.clipboard.writeText(chatLine);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <main className="page">
      <section className="composer-card">
        <h1>{t("New ideas")}</h1>
        <p className="muted">
          {t("The engine remembers {what}. 👍 and 👎 teach it your taste.", {
            what: m
              ? t("{videos} ({posted} with results), {refs} and {votes}", {
                  videos: t(m.plans + m.videoLab === 1 ? "{n} past video" : "{n} past videos", { n: m.plans + m.videoLab }),
                  posted: m.posted,
                  refs: t(m.inspo === 1 ? "{n} saved reference" : "{n} saved references", { n: m.inspo }),
                  votes: t(m.votes === 1 ? "{n} vote of yours" : "{n} votes of yours", { n: m.votes }),
                })
              : t("your past work"),
          })}
        </p>
        <div className="segmented" role="radiogroup" aria-label={t("Who comes up with the ideas")}>
          <button role="radio" aria-label={t("Local model")} aria-checked={engine === "local"} className={engine === "local" ? "on" : ""} onClick={() => setEngine("local")}>
            <b>{t("Local model")}</b>
            <span>{status?.llm.ok ? status.llm.model : t("not running")} · {t("here, ~1-2 min")}</span>
          </button>
          <button role="radio" aria-label={t("Claude in the chat")} aria-checked={engine === "claude"} className={engine === "claude" ? "on" : ""} onClick={() => setEngine("claude")}>
            <b>{t("Claude in the chat")}</b>
            <span>{t("smarter ideas · tell me in the chat")}</span>
          </button>
        </div>
        <input value={topic} placeholder={t("Topic or angle (optional): e.g. “customers who pay late”, “local sports clubs”, “Christmas”")} onChange={(e) => setTopic(e.target.value)} />
        <div className="row wrap">
          <label className="inline-label">{t("How many")}
            <select value={count} onChange={(e) => setCount(Number(e.target.value))}>{[3, 6, 9].map((n) => <option key={n}>{n}</option>)}</select>
          </label>
          <label className="inline-label">{t("Goal")}
            <select value={funnel} onChange={(e) => setFunnel(e.target.value)}>
              <option value="">{t("Mixed")}</option><option value="tofu">{funnelBg("tofu")}</option><option value="mofu">{funnelBg("mofu")}</option><option value="bofu">{funnelBg("bofu")}</option>
            </select>
          </label>
          <label className="inline-label slider">{t("Safe")}
            <input type="range" min="0" max="1" step="0.1" value={wild} onChange={(e) => setWild(Number(e.target.value))} />
            {t("Wild")}
          </label>
          <div className="grow" />
          <Busy className="primary big" disabled={engine === "local" && !status?.llm.ok} busyText={engine === "claude" ? t("Sending…") : t("Thinking… (~1-2 min)")} onClick={generate}>
            {t("Come up with ideas")}
          </Busy>
        </div>
        {pending ? (
          <div className="waiting">
            <span className="spin" />
            <div className="grow">
              <b>{t("The request is waiting for Claude")}</b>
              <p className="muted small">
                {t("{what} · {when}. Tell Claude in the chat that you clicked (or paste this):", {
                  what: t(pending.count === 1 ? "{n} idea" : "{n} ideas", { n: pending.count }) + (pending.topic ? t(" about “{topic}”", { topic: pending.topic }) : ""),
                  when: ago(pending.created),
                })}
              </p>
              <div className="copy">
                <code>{chatLine}</code>
                <button onClick={copyLine}>{copied ? t("Copied ✓") : t("Copy")}</button>
              </div>
            </div>
            <button className="link muted" onClick={() => api.cancelRequest(pending.id)}>{t("Cancel")}</button>
          </div>
        ) : null}
      </section>

      <section className="card learn">
        <div className="row">
          <h2 onClick={() => setShowLearn(!showLearn)} className="clickable">{t("What the engine has learned")} {showLearn ? "▾" : "▸"}</h2>
          <div className="grow" />
          <Busy busyText={t("Learning…")} onClick={() => api.learn().then((r) => setLearnings(r.md))}>{t("Learn again")}</Busy>
        </div>
        {showLearn ? (
          <>
            <textarea rows={14} value={learnings ?? ""} placeholder={t("Nothing yet. Vote on ideas, save inspiration and enter results, then press “Learn again”. You can write your own rules here too.")} onChange={(e) => setLearnings(e.target.value)} />
            <div className="row"><div className="grow" /><Busy onClick={() => api.saveLearnings(learnings ?? "")}>{t("Save changes")}</Busy></div>
          </>
        ) : null}
      </section>

      <nav className="piles" aria-label={t("Idea piles")}>
        <button className={pile === "new" ? "on" : ""} onClick={() => setPile("new")}>{t("New")} <span>{piles.new.length}</span></button>
        <button className={pile === "liked" ? "on liked" : "liked"} onClick={() => setPile("liked")}>{t("👍 Liked")} <span>{piles.liked.length}</span></button>
        <button className={pile === "disliked" ? "on disliked" : "disliked"} onClick={() => setPile("disliked")}>{t("👎 Disliked")} <span>{piles.disliked.length}</span></button>
      </nav>

      {ideas === null ? (
        <p className="muted center">{t("Loading…")}</p>
      ) : !shown.length ? (
        <p className="muted center">
          {pile === "new" ? t("No new ideas. Press “Come up with ideas”.") : pile === "liked" ? t("Nothing liked yet. 👍 on an idea moves it here.") : t("Nothing disliked yet. 👎 on an idea moves it here.")}
        </p>
      ) : pile === "new" ? (
        [...batches.entries()].map(([batch, xs]) => (
          <section key={batch} className="batch">
            <h3 className="muted small">{ago(batch)}{xs[0].engine === "claude" ? t(" · from Claude") : ""}</h3>
            <div className="ideas">{xs.map((i) => <IdeaCard key={i.id} i={i} />)}</div>
          </section>
        ))
      ) : (
        <div className="ideas">{shown.map((i) => <IdeaCard key={i.id} i={i} />)}</div>
      )}
    </main>
  );
};

/** One idea. In the stack: 👍 / 👎 sends it to a pile. In a pile: switch piles or send it back to the stack. */
const IdeaCard = ({ i }: { i: Idea }) => {
  const { go } = useLab();
  const prefs = useDrawPrefs();
  const [leaving, setLeaving] = useState(false);
  const voteTo = async (v: 1 | -1 | 0) => {
    setLeaving(true); // fade out while the vote saves; the live update then moves it to its pile
    await api.vote(i.id, v).catch(() => setLeaving(false));
  };
  return (
    <article className={`idea ${i.vote === 1 ? "up" : i.vote === -1 ? "down" : ""} ${leaving ? "leaving" : ""}`}>
      <div className="chips">
        <Chip>{funnelBg(i.funnel)}</Chip>
        <Chip tone={i.bet}>{i.bet === "experiment" ? t("🧪 experiment") : t("proven")}</Chip>
        <Chip>{effortBg(i.effort)}</Chip>
        {i.format ? <Chip tone="format">{i.format}</Chip> : null}
      </div>
      <h3>{i.title}</h3>
      <p className="hook"><b>{t("Hook:")}</b> {i.hook}</p>
      <p>{i.concept}</p>
      {i.grabber ? <p className="muted"><b>{t("Grabs attention:")}</b> {i.grabber}</p> : null}
      {i.why ? <p className="why">{i.why}</p> : null}
      <div className="idea-actions">
        {i.vote ? (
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
        <button className="link muted" onClick={() => api.removeIdea(i.id)}>{t("Remove")}</button>
        <div className="grow" />
        {i.planId ? (
          <a className="btn" href={`#/plan/${encodeURIComponent(i.planId)}`}>{t("Open storyboard →")}</a>
        ) : i.vote !== -1 ? (
          <Busy className="primary" busyText={t("Planning…")} onClick={async () => { const p = await api.planIdea(i.id, prefs.provider, prefs.style); go(`#/plan/${encodeURIComponent(p.id)}`); }}>{t("Make storyboard →")}</Busy>
        ) : null}
      </div>
    </article>
  );
};
