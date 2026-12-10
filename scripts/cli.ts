/**
 * Content Lab CLI (what Claude uses; you can too).  npm run plan -- <command>
 *
 *   status                                   models, sketch providers, memory size
 *   list                                     all plans
 *   new "<idea>" [--title T] [--funnel tofu|mofu|bofu] [--draw auto|none|sketch|pollinations|mflux|a1111|fal] [--style pencil|marker|comic|photo]
 *   show <id>                                plan as a shot list (markdown)
 *   revise <id> "<change>"                   re-plan with a note, keeps unchanged sketches
 *   draw <id> [--shots s1,s2] [--provider P] [--style S]
 *   frame <id> <shotId> <image>              attach an image you made elsewhere as a shot's frame
 *   ideas [--n 6] [--topic "…"] [--funnel F] [--wild 0.3]
 *   claude-ideas [--topic "…"]               (for Claude) the open idea request + everything the engine remembers
 *   add-ideas <file.json> [--request ID]     (for Claude) add ideas you wrote; answers the open request
 *   vote <ideaId> up|down|clear
 *   learn                                    rewrite memory/learnings.md from all data
 *   inspo add <url> [--note "…"]             save + analyse a TikTok/Instagram/YouTube link
 *   inspo list | inspo show <id>
 *   stats <id> --views N [--likes N --comments N --shares N --saves N --follows N --watch PCT --hold PCT --url U --note "…"]
 *   log "<text>" [--kind done|warn|work]     narrate in the app's activity feed
 */
import fsp from "node:fs/promises";
import path from "node:path";
import { planMarkdown } from "../src/export.ts";
import { addIdeas, generateIdeas, learn, vote } from "../src/ideas.ts";
import { drained, providerStatus, queueDraw, sketchMissing, type Provider } from "../src/images/index.ts";
import { addInspo, analyze, analyzed } from "../src/inspo.ts";
import { llmStatus } from "../src/llm.ts";
import { gatherMemory } from "../src/memory.ts";
import { brandContext, playbook } from "../src/knowledge.ts";
import { framesDir, listInspo, listPlans, loadIdeas, loadInspo, loadPlan, loadRequests, log, now, savePlan } from "../src/store.ts";
import { revise, storyboard } from "../src/storyboard.ts";
import type { Stats } from "../src/types.ts";
import { LANG_NAME, config } from "../shared/workspace.ts";

const argv = process.argv.slice(2);
const flag = (name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const positional = argv.filter((a, i) => !a.startsWith("--") && !argv[i - 1]?.startsWith("--"));
const [cmd, a1, a2, a3] = positional;

const drawAndWait = async (id: string, provider?: string, style?: string, shotIds?: string[]) => {
  if (provider === "none") return;
  const { provider: p, queued } = await queueDraw(id, { provider: (provider as Provider) ?? "auto", style, shotIds });
  console.log(`Drawing ${queued} frames with ${p}…`);
  await drained(id);
};

const main = async () => {
  switch (cmd) {
    case "status": {
      console.log(JSON.stringify({ llm: await llmStatus(), images: await providerStatus(), memory: (await gatherMemory()).counts }, null, 2));
      break;
    }
    case "list":
      for (const p of await listPlans()) console.log(`${p.id}\t${p.status}\t${p.funnel}\t${p.shots.length} shots\t${p.title}`);
      break;
    case "new": {
      if (!a1) throw new Error('Usage: new "<idea>"');
      const p = await sketchMissing(await storyboard(a1, { title: flag("title"), funnel: flag("funnel") }));
      console.log(`Created ${p.id}`);
      await drawAndWait(p.id, flag("draw"), flag("style"));
      console.log(planMarkdown(await loadPlan(p.id)));
      break;
    }
    case "show":
      console.log(planMarkdown(await loadPlan(a1)));
      console.log(`\nShot ids: ${(await loadPlan(a1)).shots.map((s, i) => `${i + 1}=${s.id}`).join(" ")}`);
      break;
    case "revise": {
      const p = await sketchMissing(await revise(a1, a2));
      const fresh = p.shots.filter((s) => !s.frames.some((f) => f.provider !== "sketch")).map((s) => s.id);
      if (fresh.length) await drawAndWait(p.id, flag("draw"), flag("style"), fresh);
      console.log(planMarkdown(await loadPlan(p.id)));
      break;
    }
    case "draw":
      await drawAndWait(a1, flag("provider"), flag("style"), flag("shots")?.split(","));
      console.log("Done.");
      break;
    case "frame": {
      const p = await loadPlan(a1);
      const s = p.shots.find((x) => x.id === a2) ?? p.shots[Number(a2) - 1];
      if (!s) throw new Error("No such shot (use the id or the 1-based number)");
      await fsp.mkdir(framesDir(p.id), { recursive: true });
      const name = `${s.id}-import-${Date.now().toString(36)}${path.extname(a3)}`;
      await fsp.copyFile(a3, path.join(framesDir(p.id), name));
      s.frames.push({ file: name, provider: "import", prompt: flag("prompt") ?? "", created: now() });
      s.pick = name;
      await savePlan(p);
      console.log(`Attached ${name} to shot ${p.shots.indexOf(s) + 1}`);
      break;
    }
    case "ideas": {
      const xs = await generateIdeas({ count: Number(flag("n") ?? 6), topic: flag("topic"), funnel: flag("funnel"), wild: flag("wild") ? Number(flag("wild")) : undefined });
      for (const x of xs) console.log(`\n[${x.id}] ${x.title} (${x.funnel}, ${x.effort}, ${x.bet})\n  Hook: ${x.hook}\n  ${x.concept}\n  Why: ${x.why}`);
      break;
    }
    case "claude-ideas": {
      const req = [...(await loadRequests())].reverse().find((r) => r.status === "pending");
      const topic = flag("topic") ?? req?.topic ?? "";
      const { sections: m, counts } = await gatherMemory(topic);
      const ideas = await loadIdeas();
      console.log(`# Open request
${req ? JSON.stringify(req, null, 2) : "(none: the user asked in the chat directly; default to 6 ideas, mixed funnel, wild 0.3)"}
Write ${req?.count ?? 6} ideas${topic ? ` about: ${topic}` : ""}${req?.funnel ? `, funnel ${req.funnel}` : ", mixed funnel (mostly tofu)"}; about ${Math.round((req?.count ?? 6) * (req?.wild ?? 0.3))} of them bet "experiment", the rest "proven".

# Rules
- Every field in ${LANG_NAME}. Every idea is for ${config.brand.name} and uses only real features/prices/offers from the brand file.
- Filmable by 1-3 people with a phone in one afternoon. A situation with a twist, not a topic.
- "hook" = what we literally see and hear in seconds 0-2. "why" cites the evidence below (learning, liked idea, saved reference id).
- Don't repeat used titles. Lean towards LIKED, away from DISLIKED.

# JSON shape for add-ideas (array)
[{"title":"…","hook":"…","concept":"…","grabber":"…","funnel":"tofu|mofu|bofu","format":"…","effort":"low|medium|high","why":"…","bet":"proven|experiment","inspiredBy":["<inspo or plan id>"]}]

# Memory (${counts.plans + counts.videoLab} videos, ${counts.posted} with numbers, ${counts.votes} votes, ${counts.inspo} references, ${ideas.length} ideas so far)
## Learnings
${m.learnings}
## Performance
${m.performance}
## Past work
${m.pastWork}
## Liked
${m.liked}
## Disliked
${m.disliked}
## Saved references
${m.inspiration}
## Used titles
${m.used}

# Brand
${await brandContext()}

# Playbook
${await playbook()}`);
      break;
    }
    case "add-ideas": {
      const raw = JSON.parse(await fsp.readFile(a1, "utf8"));
      const xs = await addIdeas(Array.isArray(raw) ? raw : raw.ideas, flag("engine") ?? "claude", flag("request"));
      for (const x of xs) console.log(`+ [${x.id}] ${x.title}`);
      break;
    }
    case "vote":
      await vote(a1, a2 === "up" ? 1 : a2 === "down" ? -1 : 0);
      console.log("Saved.");
      break;
    case "learn":
      console.log(await learn());
      break;
    case "inspo": {
      if (a1 === "add") {
        const x = await addInspo({ url: a2, note: flag("note") });
        analyze(x.id);
        await analyzed(x.id);
        console.log(JSON.stringify(await loadInspo(x.id), null, 2));
      } else if (a1 === "show") console.log(JSON.stringify(await loadInspo(a2), null, 2));
      else for (const x of await listInspo()) console.log(`${x.id}\t${x.status}\t${x.platform}\t${x.breakdown?.format ?? x.caption?.slice(0, 60) ?? ""}`);
      break;
    }
    case "stats": {
      const p = await loadPlan(a1);
      const n = (k: string) => (flag(k) !== undefined ? Number(flag(k)) : undefined);
      const s: Stats = { ...p.stats, postedAt: p.stats?.postedAt ?? now() };
      const set = { views: n("views"), likes: n("likes"), comments: n("comments"), shares: n("shares"), saves: n("saves"), follows: n("follows"), avgWatchPct: n("watch"), hold3sPct: n("hold") };
      for (const [k, v] of Object.entries(set)) if (v !== undefined) (s as Record<string, unknown>)[k] = v;
      if (flag("url")) s.url = flag("url");
      if (flag("note")) s.note = flag("note");
      p.stats = s;
      p.status = "posted";
      await savePlan(p);
      await log(`Results saved for ${p.title}`, "done", p.id);
      console.log(JSON.stringify(s, null, 2));
      break;
    }
    case "log":
      await log(a1, (flag("kind") as "done" | "warn" | "work") ?? undefined);
      break;
    default:
      console.log((await fsp.readFile(new URL(import.meta.url), "utf8")).split("*/")[0].replace(/^\/\*\*?|^ \* ?/gm, ""));
  }
};

main().then(
  () => process.exit(0),
  (e) => {
    console.error(`Error: ${(e as Error).message}`);
    process.exit(1);
  },
);
