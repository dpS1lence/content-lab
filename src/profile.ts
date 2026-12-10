/**
 * The creator profile: what works for THIS creator, learned from their own videos and results (src/evidence.ts),
 * their saved references and their taste (votes). It lives in memory/profile.md, which they can read and correct:
 *
 *   # What works for you            ← rebuilt automatically when new results come in
 *   ## Works / Your formats / What you can film / Your voice / Doesn't work / Test next
 *   ## Your notes                   ← theirs: kept exactly as written, read before everything else
 *
 * Every point cites its evidence in [brackets], so nothing is taken on faith. The idea engine reads this file
 * before every batch.
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import { brandContext } from "./knowledge.ts";
import bgNode from "../shared/i18n.bg.ts";
import { ask, llmStatus } from "./llm.ts";
import { fingerprint, gatherEvidence, itemLine, type Evidence } from "./evidence.ts";
import { MEMORY, PROFILE_FILE, listInspo, loadIdeas, loadRequests, log, now, readText, saveRequests } from "./store.ts";
import type { IdeaRequest } from "./types.ts";
import { t } from "../shared/i18n.ts";
import { LANG, LANG_NAME, config } from "../shared/workspace.ts";

export type ProfileParts = { works: string[]; formats: string[]; canFilm: string[]; voice: string[]; avoid: string[]; test: string[] };

const NOTES = () => `## ${t("Your notes")}`;
/** Where the creator's section starts, whichever language wrote the file (so a БГ/EN switch never loses it). */
const notesAt = (md: string) => {
  const m = md.match(new RegExp(`^## (${everyLanguage("Your notes").map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\s*$`, "m"));
  return m ? { at: m.index!, end: m.index! + m[0].length } : null;
};
/** A string in English and in every built-in translation: the file may have been written in another language. */
const everyLanguage = (k: string) => [...new Set([k, t(k), bgNode[k]].filter(Boolean))];
const HINT_EN = "_Write your own rules here (who you can film, what you never do, what you want more of). The engine reads them first and never rewrites this part._";
const NOTES_HINT = () => t(HINT_EN);

/** The creator's own section, kept word for word through every rebuild. */
export const profileNotes = (md: string) => {
  const n = notesAt(md);
  // The hint, in whichever language the file was written: an italic line that isn't the creator's.
  return n ? everyLanguage(HINT_EN).reduce((s, h) => s.replace(h, ""), md.slice(n.end)).trim() : "";
};
/** The fingerprint of the evidence the profile was built from (an HTML comment in the file). */
const builtFrom = (md: string) => md.match(/<!-- evidence: ([\w-]+) -->/)?.[1] ?? "";
const builtAt = (md: string) => md.match(/<!-- built: ([\dT:.Z-]+) -->/)?.[1] ?? "";

export const readProfile = () => readText(PROFILE_FILE);

/** Is there evidence the profile hasn't learned from yet? */
export const profileState = async (e?: Evidence) => {
  const ev = e ?? (await gatherEvidence());
  const md = await readProfile();
  return { exists: !!md.trim(), builtAt: builtAt(md) || null, stale: !md.trim() || builtFrom(md) !== fingerprint(ev) };
};

const SCHEMA = {
  type: "object",
  properties: Object.fromEntries(
    (["works", "formats", "canFilm", "voice", "avoid", "test"] as const).map((k) => [k, { type: "array", items: { type: "string" } }]),
  ),
  required: ["works", "formats", "canFilm", "voice", "avoid", "test"],
};

/** Everything the profile is learned from, as prompt text (also printed for Claude in the chat). */
export const profileInput = async (e?: Evidence) => {
  const ev = e ?? (await gatherEvidence());
  const [refs, ideas, md] = await Promise.all([listInspo(), loadIdeas(), readProfile()]);
  const b = ev.baseline;
  const solid = ev.ranked.filter((i) => i.verdict === "solid");
  const unposted = ev.items.filter((i) => !i.posted && i.made === "labs");
  const liked = ideas.filter((i) => i.vote === 1).slice(-12);
  const disliked = ideas.filter((i) => i.vote === -1).slice(-12);
  const saved = refs.filter((x) => x.breakdown).slice(0, 12);
  const notes = profileNotes(md);
  return `## The brand (from its brand file)
${(await brandContext(9000)) || "(no brand file)"}

## The creator's own notes (follow these)
${notes || "(none)"}

## How results are judged
${b ? `This account's usual video gets ${b.views} views${b.watchPct != null ? ` and is watched ${b.watchPct}% through` : ""} (median of ${b.posts} posts since ${b.since.slice(0, 10)}). "2.3× usual" = 2.3 times that. Winner ≥ 1.5×, flop < 0.67×.` : "Not enough posted videos with numbers yet (fewer than 3): there is no baseline, so everything below is a hypothesis."}
${ev.account ? `Account: @${ev.account.username}${ev.account.followers ? `, ${ev.account.followers} followers` : ""}.` : ""}

## Winners (far above usual)
${ev.winners.slice(0, 10).map((i) => itemLine(i, 400)).join("\n") || "(none yet)"}

## Around usual
${solid.slice(0, 8).map((i) => itemLine(i, 200)).join("\n") || "(none yet)"}

## Flops (far below usual)
${ev.flops.slice(0, 8).map((i) => itemLine(i, 200)).join("\n") || "(none yet)"}

## Made in Labs but not posted (shows what they film; no result)
${unposted.slice(0, 10).map((i) => itemLine(i, 200)).join("\n") || "(none)"}

## References they saved (formats they want to try)
${saved.map((x) => `- [${x.id}] ${x.platform}${x.liked ? " ★" : ""}: format “${x.breakdown!.format}”, hook “${x.breakdown!.hook}”, why it works “${x.breakdown!.whyItWorks}”${x.note ? `, their note: “${x.note}”` : ""}`).join("\n") || "(none)"}

## Their taste in ideas (votes: taste only, not results)
Liked: ${liked.map((i) => `“${i.title}”`).join(", ") || "(none)"}
Disliked: ${disliked.map((i) => `“${i.title}”`).join(", ") || "(none)"}`;
};

export const PROFILE_TASK = () => `Write this creator's profile from the evidence above. Rules:
- Judge by results relative to THIS account (the × numbers), never by what sounds good. Votes are taste, not results.
- Be concrete: name the format, the situation, who is on camera, where, what the hook says. No generic advice ("post consistently", "use trends").
- Every point ends with the evidence in brackets, e.g. [video:…] [post:…] or a reference id. A point without evidence is a hypothesis: put it under "test".
- "formats": the kinds of video they actually make, each with how many and how they do (e.g. "Street question to parents at an event: 4 videos, 2 winners (up to 22×)").
- "canFilm": the people, places, events, props and resources that recur in their videos: what a new idea can rely on.
- "voice": tone, language, length, pacing, how they talk to the viewer.
- "avoid": what fell flat, with evidence. "test": 3-5 concrete experiments worth running next, each with why.
- Little evidence (fewer than ~5 posted videos with results): say so in "works" and keep points tentative.
- 3-7 short points per list. Write everything in ${LANG_NAME}.`;

/** Profile parts → memory/profile.md, keeping the creator's notes. */
export const writeProfile = async (p: Partial<ProfileParts>, engine: string, e?: Evidence) => {
  const ev = e ?? (await gatherEvidence());
  const notes = profileNotes(await readProfile());
  const list = (xs?: string[]) => (xs?.length ? xs.map((x) => `- ${String(x).replace(/^-\s*/, "").trim()}`).join("\n") : `- ${t("(nothing yet)")}`);
  const when = new Date().toLocaleString(LANG === "bg" ? "bg-BG" : "en-GB");
  const b = ev.baseline;
  const md = `# ${t("What works for you")}
_${t("Built {when} from {videos} videos ({results} with results{usual}) by {engine}. Rebuilt when new results come in; “Your notes” at the end stay as you write them.", {
    when,
    videos: ev.items.length,
    results: ev.ranked.length,
    usual: b ? t(", usually {n} views", { n: b.views }) : "",
    engine,
  })}_
<!-- evidence: ${fingerprint(ev)} -->
<!-- built: ${now()} -->

## ${t("Works")}
${list(p.works)}

## ${t("Your formats")}
${list(p.formats)}

## ${t("What you can film")}
${list(p.canFilm)}

## ${t("Your voice")}
${list(p.voice)}

## ${t("Doesn’t work")}
${list(p.avoid)}

## ${t("Test next")}
${list(p.test)}

${NOTES()}
${notes || NOTES_HINT()}
`;
  await fsp.mkdir(MEMORY, { recursive: true });
  await fsp.writeFile(PROFILE_FILE, md);
  return md;
};

/** Save the creator's own notes (the rest of the profile stays as it is). */
export const saveProfileNotes = async (notes: string) => {
  const md = await readProfile();
  const n = notesAt(md);
  const head = n ? md.slice(0, n.at) : md ? `${md.trimEnd()}\n\n` : `# ${t("What works for you")}\n\n`;
  await fsp.mkdir(MEMORY, { recursive: true });
  await fsp.writeFile(PROFILE_FILE, `${head}${NOTES()}\n${notes.trim() || NOTES_HINT()}\n`);
};

let building: Promise<string> | null = null;
/** Learn the profile with the local model (or the Claude API). */
export const buildProfile = () =>
  (building ??= (async () => {
    const ev = await gatherEvidence();
    await log(t("Learning what works for you from {n} videos ({r} with results)…", { n: ev.items.length, r: ev.ranked.length }), "work");
    const { data, engine } = await ask<ProfileParts>({
      system: `You are a sharp short-form video strategist studying one creator's own channel${config.brand.name ? ` (${config.brand.name})` : ""}. You only trust evidence.`,
      prompt: `${await profileInput(ev)}\n\n## Task\n${PROFILE_TASK()}`,
      schema: SCHEMA,
      temperature: 0.3,
    });
    const md = await writeProfile(data, engine, ev);
    await log(t("Profile updated: what works for you"), "done");
    return md;
  })().finally(() => (building = null)));

/** "Claude in the chat" mode: file a request; Claude answers it with `npm run plan -- set-profile`. */
export const requestProfile = async () => {
  const reqs = await loadRequests();
  for (const r of reqs) if (r.status === "pending") r.status = "cancelled";
  const req: IdeaRequest = { id: `r${Date.now().toString(36)}`, created: now(), kind: "profile", count: 0, wild: 0, status: "pending" };
  await saveRequests([...reqs.slice(-30), req]);
  await log(t("Claude in the chat is asked to update what works for you"), "work");
  return req;
};

/** Rebuild by itself when there are new results and a model is available (at most every 6 hours). */
export const autoProfile = async () => {
  if (building) return;
  const ev = await gatherEvidence();
  const st = await profileState(ev);
  if (!st.stale || !ev.items.length) return;
  if (st.builtAt && Date.now() - Date.parse(st.builtAt) < 6 * 3600_000) return;
  if (!(await llmStatus()).ok) return;
  await buildProfile().catch((e) => log(t("Learning failed: {error}", { error: (e as Error).message }), "warn"));
};

export const profileExists = () => fs.existsSync(PROFILE_FILE);
