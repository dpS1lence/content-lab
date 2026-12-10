/**
 * The idea engine. Ideas are built on evidence, not invented from the brand file:
 *   - remixes ("proven"): a format that worked for THIS creator (src/evidence.ts), with a new angle
 *   - experiments: a format from a saved reference or a test from the profile, adapted to what they can film
 * It reads the creator's profile (src/profile.ts) first. "Make this" turns an idea straight into a video in the
 * editor; once that video is posted, its result comes back to the idea.
 */
import { brandContext, playbook } from "./knowledge.ts";
import { ask, type Schema } from "./llm.ts";
import { gatherEvidence, itemLine, type Evidence } from "./evidence.ts";
import { buildProfile, readProfile } from "./profile.ts";
import { listInspo, loadIdeas, loadRequests, log, now, saveIdeas, saveRequests } from "./store.ts";
import { FUNNELS, type Idea, type IdeaRequest } from "./types.ts";
import { createVideo } from "./videolab.ts";
import { t } from "../shared/i18n.ts";
import { LANG, LANG_NAME, config } from "../shared/workspace.ts";

const IDEAS_SCHEMA: Schema = {
  type: "object",
  properties: {
    ideas: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          hook: { type: "string", description: "Seconds 0-2: what we literally see and hear" },
          concept: { type: "string", description: "The whole video in 2-4 sentences" },
          shots: { type: "array", items: { type: "string" }, description: "3-6 shots in order: what the camera sees + what is said" },
          funnel: { type: "string", enum: [...FUNNELS] },
          format: { type: "string", description: "The format in a few words, in the creator's terms" },
          effort: { type: "string", enum: ["low", "medium", "high"] },
          bet: { type: "string", enum: ["proven", "experiment"] },
          inspiredBy: { type: "array", items: { type: "string" }, description: "The refs it builds on, without brackets: video:…, post:… or a reference id" },
          why: { type: "string", description: "The evidence, with numbers: what it builds on and what changes" },
        },
        required: ["title", "hook", "concept", "shots", "funnel", "format", "effort", "bet", "inspiredBy", "why"],
      },
    },
  },
  required: ["ideas"],
};

/** Everything the idea engine reads, as prompt text (also printed for Claude in the chat). */
export const ideaInput = async (topic = "", e?: Evidence) => {
  const ev = e ?? (await gatherEvidence());
  const [profile, refs, ideas] = await Promise.all([readProfile(), listInspo(), loadIdeas()]);
  const words = new Set(topic.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3));
  const hits = (s: string) => [...words].filter((w) => s.toLowerCase().includes(w)).length;
  const saved = refs
    .filter((x) => x.breakdown)
    .map((x) => ({ x, s: (x.liked ? 3 : 0) + 2 * hits(`${x.caption} ${x.note} ${x.breakdown!.format} ${x.breakdown!.tags.join(" ")}`) }))
    .sort((a, b) => b.s - a.s || b.x.added.localeCompare(a.x.added))
    .slice(0, 10)
    .map(({ x }) => x);
  const liked = ideas.filter((i) => i.vote === 1).slice(-12);
  const disliked = ideas.filter((i) => i.vote === -1).slice(-12);
  const made = ideas.filter((i) => i.videoId);
  return `## What works for this creator (their profile; "Your notes" are their own rules: follow them)
${profile.trim() || "(no profile yet: lean on the evidence below and say ideas are hypotheses)"}

## Their best videos (remix these)
${ev.winners.slice(0, 8).map((i) => itemLine(i, 300)).join("\n") || "(no winners yet)"}

## Around usual
${ev.ranked.filter((i) => i.verdict === "solid").slice(0, 5).map((i) => itemLine(i, 140)).join("\n") || "(none)"}

## Flops (don't repeat these)
${ev.flops.slice(0, 5).map((i) => itemLine(i, 140)).join("\n") || "(none)"}

## Saved references (formats to borrow; never copy the content)
${saved.map((x) => `- [${x.id}] ${x.platform}${x.author ? ` @${x.author}` : ""}${x.liked ? " ★" : ""}: format “${x.breakdown!.format}”, hook “${x.breakdown!.hook}”, why “${x.breakdown!.whyItWorks}”, how to adapt “${x.breakdown!.stealThis}”${x.note ? `, their note: “${x.note}”` : ""}`).join("\n") || "(nothing saved)"}

## Their taste (votes on earlier ideas)
Liked: ${liked.map((i) => `“${i.title}” (${i.format})`).join("; ") || "(none)"}
Disliked: ${disliked.map((i) => `“${i.title}” (${i.format})`).join("; ") || "(none)"}
${made.length ? `Made into videos: ${made.map((i) => `“${i.title}”`).join("; ")}` : ""}

## Already made or suggested (don't repeat)
${[...ev.items.map((i) => i.title), ...ideas.slice(-50).map((i) => i.title)].join(" · ") || "(none)"}`;
};

export const IDEA_TASK = (o: { count: number; topic?: string; funnel?: string; wild: number }) => {
  const experiments = Math.round(o.count * o.wild);
  return `Give ${o.count} video ideas${o.topic ? ` about: ${o.topic}` : ""}${o.funnel ? `, funnel stage ${o.funnel}` : ""}.
- ${o.count - experiments} "proven": a remix of one of their winners (or around-usual videos if there are no winners). Keep what made it work (the format, the kind of hook, who is on camera) and change the topic, the question or the angle. Put that video's ref in inspiredBy and say in "why" what you keep and what you change, with its × number.
- ${experiments} "experiment": something new for them: a saved reference's format or a "Test next" point from the profile, adapted to what they can film. Put the reference id in inspiredBy and say in "why" what you're testing.
- Only what THEY can film: the people, places, events and props in "What you can film" and their videos. No actors, sets or locations they don't have.
- In their voice and length (see "Your voice" and the durations above). "hook" is what we see and hear in seconds 0-2, not a title.
- "shots": 3-6 short lines, each what the camera sees + what is said. Filmable on a phone.
- If an idea mentions the product, offer or price, use only what the brand file says${config.brand.name ? ` about ${config.brand.name}` : ""}.
- If there is little evidence, say so in "why" instead of inventing numbers.
- Write every field in ${LANG_NAME}.`;
};

export const generateIdeas = async (o: { count?: number; topic?: string; funnel?: string; wild?: number } = {}) => {
  const count = Math.min(Math.max(o.count ?? 6, 1), 12);
  const wild = o.wild ?? 0.3;
  const ev = await gatherEvidence();
  if (!(await readProfile()).trim() && ev.items.length) await buildProfile().catch(() => {}); // first time: learn before suggesting
  await log(t(o.topic ? "Thinking up {count} ideas about “{topic}” from {videos} of your videos ({winners} winners)" : "Thinking up {count} ideas from {videos} of your videos ({winners} winners)", { count, topic: o.topic ?? "", videos: ev.items.length, winners: ev.winners.length }), "work");
  const { data, engine, ms } = await ask<{ ideas: Partial<Idea>[] }>({
    system: `You come up with short-form video ideas for one specific creator${config.brand.name ? ` (${config.brand.name})` : ""}: ideas they can film this week, in their own style, built on what already worked for them.

## Brand file
${await brandContext(9000)}

## Playbook
${(await playbook()).slice(0, 3000)}`,
    prompt: `${await ideaInput(o.topic ?? "", ev)}\n\n## Task\n${IDEA_TASK({ count, topic: o.topic, funnel: o.funnel, wild })}`,
    schema: IDEAS_SCHEMA,
    temperature: 0.8,
  });
  const fresh = normalize((data.ideas ?? []).slice(0, count), now(), engine);
  await saveIdeas([...(await loadIdeas()), ...fresh]);
  await log(t("{n} new ideas ({s} s, {engine})", { n: fresh.length, s: Math.round(ms / 1000), engine }), "done");
  return fresh;
};

/** Raw ideas (from a model or from Claude in the chat) → clean Idea records. */
const normalize = (raw: Partial<Idea>[], batch: string, engine: string): Idea[] =>
  raw
    .filter((x) => x.title?.trim())
    .map((x, i) => ({
      id: `i${Date.now().toString(36)}${i}`,
      created: batch,
      batch,
      title: String(x.title).trim(),
      hook: String(x.hook ?? ""),
      concept: String(x.concept ?? ""),
      shots: Array.isArray(x.shots) ? x.shots.map(String).filter((s) => s.trim()).slice(0, 8) : [],
      funnel: (FUNNELS as readonly string[]).includes(x.funnel as string) ? x.funnel! : "tofu",
      format: String(x.format ?? ""),
      effort: ["low", "medium", "high"].includes(x.effort as string) ? x.effort! : "medium",
      why: String(x.why ?? ""),
      bet: x.bet === "experiment" ? "experiment" : "proven",
      inspiredBy: Array.isArray(x.inspiredBy) ? x.inspiredBy.map((r) => String(r).replace(/^\[|\]$/g, "")) : [],
      engine,
    }));

// ── "Claude in the chat" mode ─────────────────────────────────────────────
/** The app files a request; the user tells Claude in the chat; Claude answers it with addIdeas(). */
export const requestIdeas = async (o: { count?: number; topic?: string; funnel?: string; wild?: number }) => {
  const reqs = await loadRequests();
  for (const r of reqs) if (r.status === "pending") r.status = "cancelled"; // one open request at a time
  const req: IdeaRequest = {
    id: `r${Date.now().toString(36)}`,
    kind: "ideas",
    created: now(),
    count: Math.min(Math.max(o.count ?? 6, 1), 12),
    topic: o.topic?.trim() || undefined,
    funnel: o.funnel || undefined,
    wild: o.wild ?? 0.3,
    status: "pending",
  };
  await saveRequests([...reqs.slice(-30), req]);
  await log(t(req.topic ? "A request for {n} ideas is waiting for Claude in the chat (topic: “{topic}”)" : "A request for {n} ideas is waiting for Claude in the chat", { n: req.count, topic: req.topic ?? "" }), "work");
  return req;
};

export const cancelRequest = async (id: string) => {
  const reqs = await loadRequests();
  const r = reqs.find((x) => x.id === id);
  if (r && r.status === "pending") r.status = "cancelled";
  await saveRequests(reqs);
};

/** Close the open request (or the given one) once Claude answered it. */
export const answerRequest = async (kind: "ideas" | "profile", requestId?: string) => {
  const reqs = await loadRequests();
  const r = requestId ? reqs.find((x) => x.id === requestId) : [...reqs].reverse().find((x) => x.status === "pending" && (x.kind ?? "ideas") === kind);
  if (r) Object.assign(r, { status: "done", answered: now() });
  await saveRequests(reqs);
};

/** Append ideas written outside the local engine (Claude in the chat). Answers the open request. */
export const addIdeas = async (raw: Partial<Idea>[], engine = "claude", requestId?: string) => {
  const fresh = normalize(raw, now(), engine);
  if (!fresh.length) throw new Error(t("No valid ideas (each needs a title)"));
  await saveIdeas([...(await loadIdeas()), ...fresh]);
  await answerRequest("ideas", requestId);
  await log(t("{n} new ideas from {engine}", { n: fresh.length, engine: engine === "claude" ? "Claude" : engine }), "done");
  return fresh;
};

/** 👍 / 👎 on an idea: taste. The profile learns from results; votes only steer the next batch. */
export const vote = async (id: string, v: 1 | -1 | 0) => {
  const all = await loadIdeas();
  const idea = all.find((i) => i.id === id);
  if (!idea) throw new Error(t("No such idea"));
  if (v === 0) {
    delete idea.vote;
    delete idea.votedAt;
  } else Object.assign(idea, { vote: v, votedAt: now() });
  await saveIdeas(all);
  return idea;
};

export const removeIdea = async (id: string) => saveIdeas((await loadIdeas()).filter((i) => i.id !== id));

/** The brief a video made from an idea starts with (projects/<id>/brief.md in the editor). */
export const ideaBrief = (i: Idea) => `${t("From an idea in Labs ({id}).", { id: i.id })}

**${t("Hook")} (0–2 s):** ${i.hook}

${i.concept}
${i.shots?.length ? `\n## ${t("What to film")}\n${i.shots.map((s, n) => `${n + 1}. ${s}`).join("\n")}\n` : ""}
## ${t("Why this should work")}
${i.why}${i.inspiredBy.length ? `\n${t("Builds on")}: ${i.inspiredBy.map((r) => `[${r}]`).join(" ")}` : ""}
${t("Format")}: ${i.format} · ${t("Effort")}: ${t(({ low: "easy", medium: "medium", high: "hard" } as const)[i.effort] ?? i.effort)}`;

/** "Make this": the idea becomes a video in the editor. Its result comes back here once it's posted. */
export const makeVideo = async (id: string) => {
  const all = await loadIdeas();
  const idea = all.find((i) => i.id === id);
  if (!idea) throw new Error(t("No such idea"));
  if (idea.videoId) return { id: idea.videoId };
  const v = await createVideo({ title: idea.title, prompt: ideaBrief(idea), funnel: idea.funnel, language: LANG });
  Object.assign(idea, { videoId: v.id, vote: idea.vote ?? 1, votedAt: idea.votedAt ?? now() }); // making it is the strongest "yes"
  await saveIdeas(all);
  await log(t("“{title}” is now a video: {id}", { title: idea.title, id: v.id }), "done");
  return v;
};

/** How an idea's video did, once it's posted: the result the next batch learns from. */
export const ideaResults = async (ideas: Idea[], e?: Evidence) => {
  const ev = e ?? (await gatherEvidence());
  const byRef = new Map(ev.items.map((i) => [i.ref, i]));
  const refs = new Map((await listInspo()).map((x) => [x.id, x]));
  return ideas.map((i) => {
    const v = i.videoId ? byRef.get(`video:${i.videoId}`) : undefined;
    return {
      ...i,
      result: v ? { posted: v.posted, views: v.views ?? null, x: v.x ?? null, verdict: v.verdict ?? null, url: v.url ?? null } : null,
      /** The things it builds on, with their results (for the card). */
      basis: i.inspiredBy.map((r) => {
        const b = byRef.get(r);
        if (b) return { ref: r, kind: "video" as const, title: b.title, x: b.x ?? null, url: b.url ?? null };
        const x = refs.get(r);
        if (x) return { ref: r, kind: "reference" as const, title: x.breakdown?.format ?? x.caption?.slice(0, 60) ?? r, x: null, url: x.url ?? null };
        return { ref: r, kind: "unknown" as const, title: null, x: null, url: null };
      }),
    };
  });
};
