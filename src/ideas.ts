/** Idea generator + learning loop. Reads memory, writes ideas; votes and stats feed back in. */
import fsp from "node:fs/promises";
import { brandContext, playbook } from "./knowledge.ts";
import { ask, type Schema } from "./llm.ts";
import { gatherMemory } from "./memory.ts";
import { LEARNINGS_FILE, loadIdeas, loadRequests, log, now, saveIdeas, saveRequests } from "./store.ts";
import { FUNNELS, type Idea, type IdeaRequest } from "./types.ts";
import { t } from "../shared/i18n.ts";
import { LANG, LANG_NAME, config } from "../shared/workspace.ts";

const BRAND = () => `${config.brand.name} (${config.brand.url})`;

const IDEAS_SCHEMA: Schema = {
  type: "object",
  properties: {
    ideas: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          hook: { type: "string", description: "First 2 seconds: what we see and hear" },
          concept: { type: "string", description: "The whole video in 2-4 sentences, filmable" },
          grabber: { type: "string", description: "The extra visual attention grabber in the frame" },
          funnel: { type: "string", enum: [...FUNNELS] },
          format: { type: "string", description: "skit, POV, street interview, tutorial, series episode…" },
          effort: { type: "string", enum: ["low", "medium", "high"] },
          why: { type: "string", description: "Why this should work, citing what we learned / what performed / which saved video" },
          bet: { type: "string", enum: ["proven", "experiment"] },
          inspiredBy: { type: "array", items: { type: "string" }, description: "ids in [brackets] from memory that this builds on" },
        },
        required: ["title", "hook", "concept", "grabber", "funnel", "format", "effort", "why", "bet", "inspiredBy"],
      },
    },
  },
  required: ["ideas"],
};

export const generateIdeas = async (o: { count?: number; topic?: string; funnel?: string; wild?: number } = {}) => {
  const count = Math.min(Math.max(o.count ?? 6, 1), 12);
  const wild = o.wild ?? 0.3;
  const { sections: m, counts } = await gatherMemory(o.topic ?? "");
  await log(t(o.topic ? "Thinking up {count} ideas about “{topic}” (memory: {videos} videos, {refs} references, {votes} votes)" : "Thinking up {count} ideas (memory: {videos} videos, {refs} references, {votes} votes)", { count, topic: o.topic ?? "", videos: counts.plans + counts.videoLab, refs: counts.inspo, votes: counts.votes }), "work");
  const system = `You are the head of content for the short-form video channel of ${BRAND()}. You invent ideas that are cheap to film, stop the scroll in 2 seconds, and fit the brand. You learn from data: double down on what performed and what the owner liked, avoid what they disliked, and steal formats (never content) from saved references.

${await brandContext()}

## Playbook
${await playbook()}`;
  const prompt = `## What we've learned so far
${m.learnings}

## Performance of posted videos
${m.performance}

## Past work (don't repeat these)
${m.pastWork}

## Ideas the owner LIKED (more like these)
${m.liked}

## Ideas the owner REJECTED (avoid these patterns)
${m.disliked}

## Saved references from TikTok/Instagram (steal the format, not the content)
${m.inspiration}

## Titles already used
${m.used || "(none)"}

## Task
Give ${count} new video ideas${o.topic ? ` about: ${o.topic}` : ""}${o.funnel ? `, funnel stage ${o.funnel}` : ", mixed funnel (mostly TOFU)"}.
About ${Math.round(count * (1 - wild))} should be "proven" bets (build on what worked or was liked) and ${Math.round(count * wild)} "experiment" bets (new formats we haven't tried).
Each must be filmable by 1-3 people with a phone in one afternoon. Be specific and visual: a skit, a situation, a character, a twist. Not a topic or a list of benefits.
"hook" is NOT the title: it's what we literally see and hear in seconds 0-2 (picture + first line).
Every idea promotes ${config.brand.name} and uses only real features, prices and offers from the brand file.
LANGUAGE: write EVERY field in ${LANG_NAME} (title, hook, concept, grabber, format, why).`;
  const { data, engine, ms } = await ask<{ ideas: Omit<Idea, "id" | "created" | "batch">[] }>({ system, prompt, schema: IDEAS_SCHEMA, temperature: 0.9 });
  const batch = now();
  const fresh = normalize((data.ideas ?? []).slice(0, count), batch, engine);
  const all = await loadIdeas();
  await saveIdeas([...all, ...fresh]);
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
      grabber: String(x.grabber ?? ""),
      funnel: (FUNNELS as readonly string[]).includes(x.funnel as string) ? x.funnel! : "tofu",
      format: String(x.format ?? ""),
      effort: ["low", "medium", "high"].includes(x.effort as string) ? x.effort! : "medium",
      why: String(x.why ?? ""),
      bet: x.bet === "experiment" ? "experiment" : "proven",
      inspiredBy: Array.isArray(x.inspiredBy) ? x.inspiredBy.map(String) : [],
      engine,
    }));

// ── "Claude in the chat" mode ─────────────────────────────────────────────
/** The app files a request; the user tells Claude in the chat; Claude answers it with addIdeas(). */
export const requestIdeas = async (o: { count?: number; topic?: string; funnel?: string; wild?: number }) => {
  const reqs = await loadRequests();
  for (const r of reqs) if (r.status === "pending") r.status = "cancelled"; // one open request at a time
  const req: IdeaRequest = {
    id: `r${Date.now().toString(36)}`,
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

/** Append ideas written outside the local engine (Claude in the chat). Answers the open request. */
export const addIdeas = async (raw: Partial<Idea>[], engine = "claude", requestId?: string) => {
  const batch = now();
  const fresh = normalize(raw, batch, engine);
  if (!fresh.length) throw new Error(t("No valid ideas (each needs a title)"));
  await saveIdeas([...(await loadIdeas()), ...fresh]);
  const reqs = await loadRequests();
  const r = requestId ? reqs.find((x) => x.id === requestId) : [...reqs].reverse().find((x) => x.status === "pending");
  if (r) Object.assign(r, { status: "done", answered: batch });
  await saveRequests(reqs);
  await log(t("{n} new ideas from {engine}", { n: fresh.length, engine: engine === "claude" ? "Claude" : engine }), "done");
  return fresh;
};

/** 👍 / 👎 on an idea. Every 8 votes the engine re-learns automatically. */
export const vote = async (id: string, v: 1 | -1 | 0) => {
  const all = await loadIdeas();
  const idea = all.find((i) => i.id === id);
  if (!idea) throw new Error(t("No such idea"));
  if (v === 0) {
    delete idea.vote;
    delete idea.votedAt;
  } else Object.assign(idea, { vote: v, votedAt: now() });
  await saveIdeas(all);
  const votes = all.filter((i) => i.vote).length;
  if (v !== 0 && votes % 8 === 0) void learn().catch((e) => log(t("Learning failed: {error}", { error: e.message }), "warn"));
  return idea;
};

export const removeIdea = async (id: string) => saveIdeas((await loadIdeas()).filter((i) => i.id !== id));

/** Distill memory into a short, opinionated learnings file. You can also edit memory/learnings.md by hand. */
export const learn = async () => {
  const { sections: m, counts } = await gatherMemory();
  await log(t("Updating what the engine has learned…"), "work");
  const { data, engine } = await ask<{ learnings: string[]; experiments: string[]; avoid: string[] }>({
    system: `You are a content strategist reviewing the data of the ${BRAND()} channel. Be concrete, short and honest. Base every point on the evidence given; if there is little data, say what to test. Write everything in ${LANG_NAME}.`,
    prompt: `${await brandContext()}

## Previous learnings
${m.learnings}

## Performance
${m.performance}

## Liked ideas
${m.liked}

## Rejected ideas
${m.disliked}

## Saved references
${m.inspiration}

## Past work
${m.pastWork}

Write in ${LANG_NAME}: 5-10 learnings (what works for this channel/owner and why), 3-5 experiments to run next, 3-5 things to avoid.`,
    schema: {
      type: "object",
      properties: { learnings: { type: "array", items: { type: "string" } }, experiments: { type: "array", items: { type: "string" } }, avoid: { type: "array", items: { type: "string" } } },
      required: ["learnings", "experiments", "avoid"],
    },
    temperature: 0.3,
  });
  const when = new Date().toLocaleString(LANG === "bg" ? "bg-BG" : "en-GB");
  const md = `# ${t("What the engine has learned")}
_${t("Updated {when} from {videos} videos ({posted} with results), {votes} votes, {refs} references ({engine}). Edit freely: the engine reads this file before every batch of ideas.", { when, videos: counts.plans + counts.videoLab, posted: counts.posted, votes: counts.votes, refs: counts.inspo, engine })}_

## ${t("Works")}
${data.learnings.map((x) => `- ${x}`).join("\n")}

## ${t("To test")}
${data.experiments.map((x) => `- ${x}`).join("\n")}

## ${t("To avoid")}
${data.avoid.map((x) => `- ${x}`).join("\n")}
`;
  await fsp.writeFile(LEARNINGS_FILE, md);
  await log(t("Learnings updated"), "done");
  return md;
};
