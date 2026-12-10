/**
 * Labs CLI for the Ideas half (what Claude uses; you can too).  npm run plan -- <command>
 *
 *   status                                   text model, tools, memory size
 *   evidence                                 every video and post, judged against the account's usual numbers
 *   profile                                  what works for you (memory/profile.md)
 *   learn                                    rebuild the profile with the local model / Claude API
 *   claude-profile                           (for Claude) everything the profile is learned from + the JSON shape
 *   set-profile <file.json> [--request ID]   (for Claude) write the profile you made; keeps "Your notes"
 *   ideas [--n 6] [--topic "…"] [--funnel F] [--wild 0.3]
 *   claude-ideas [--topic "…"]               (for Claude) the open request + profile + evidence + the JSON shape
 *   add-ideas <file.json> [--request ID]     (for Claude) add ideas you wrote; answers the open request
 *   vote <ideaId> up|down|clear
 *   make <ideaId>                            turn an idea into a video in the editor
 *   inspo add <url> [--note "…"]             save + analyse a TikTok/Instagram/YouTube link
 *   inspo list | inspo show <id>
 *   log "<text>" [--kind done|warn|work]     narrate in the app's activity feed
 */
import fsp from "node:fs/promises";
import { addIdeas, answerRequest, generateIdeas, IDEA_TASK, ideaInput, makeVideo, vote } from "../src/ideas.ts";
import { addInspo, analyze, analyzed } from "../src/inspo.ts";
import { llmStatus } from "../src/llm.ts";
import { gatherEvidence, itemLine } from "../src/evidence.ts";
import { brandContext, playbook } from "../src/knowledge.ts";
import { PROFILE_TASK, buildProfile, profileInput, readProfile, writeProfile, type ProfileParts } from "../src/profile.ts";
import { listInspo, loadIdeas, loadInspo, loadRequests, log } from "../src/store.ts";
import { LANG_NAME } from "../shared/workspace.ts";

const argv = process.argv.slice(2);
const flag = (name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const positional = argv.filter((a, i) => !a.startsWith("--") && !argv[i - 1]?.startsWith("--"));
const [cmd, a1, a2] = positional;

const openRequest = async (kind: "ideas" | "profile") => [...(await loadRequests())].reverse().find((r) => r.status === "pending" && (r.kind ?? "ideas") === kind);

const IDEA_SHAPE = `[{"title":"…","hook":"…","concept":"…","shots":["…","…","…"],"funnel":"tofu|mofu|bofu","format":"…","effort":"low|medium|high","bet":"proven|experiment","inspiredBy":["video:<id>","post:<id>","<reference id>"],"why":"…"}]`;
const PROFILE_SHAPE = `{"works":["… [video:…]"],"formats":["…"],"canFilm":["…"],"voice":["…"],"avoid":["…"],"test":["…"]}`;

const main = async () => {
  switch (cmd) {
    case "status": {
      const ev = await gatherEvidence();
      const ideas = await loadIdeas();
      console.log(JSON.stringify({ llm: await llmStatus(), videos: ev.items.length, results: ev.ranked.length, baseline: ev.baseline, winners: ev.winners.length, flops: ev.flops.length, refs: (await listInspo()).length, ideas: ideas.length, votes: ideas.filter((i) => i.vote).length }, null, 2));
      break;
    }
    case "evidence": {
      const ev = await gatherEvidence();
      console.log(ev.baseline ? `Usual: ${ev.baseline.views} views${ev.baseline.watchPct != null ? `, ${ev.baseline.watchPct}% watched` : ""} (median of ${ev.baseline.posts} posts since ${ev.baseline.since.slice(0, 10)})\n` : "No baseline yet (fewer than 3 posted videos with numbers).\n");
      for (const i of ev.items) console.log(itemLine(i, 160));
      break;
    }
    case "profile":
      console.log((await readProfile()) || "(no profile yet: run learn, or claude-profile)");
      break;
    case "learn":
      console.log(await buildProfile());
      break;
    case "claude-profile": {
      const req = await openRequest("profile");
      console.log(`# Open request
${req ? JSON.stringify(req, null, 2) : "(none: the user asked in the chat directly)"}

${await profileInput()}

# Task
${PROFILE_TASK()}

Save it as JSON and run: npm run plan -- set-profile <file.json>${req ? ` --request ${req.id}` : ""}
# JSON shape
${PROFILE_SHAPE}

# Current profile (keep what still holds; "Your notes" are kept automatically)
${(await readProfile()) || "(none yet)"}`);
      break;
    }
    case "set-profile": {
      if (!a1) throw new Error("Usage: set-profile <file.json>");
      const parts = JSON.parse(await fsp.readFile(a1, "utf8")) as Partial<ProfileParts>;
      console.log(await writeProfile(parts, flag("engine") ?? "Claude"));
      await answerRequest("profile", flag("request"));
      await log("Claude updated what works for you", "done");
      break;
    }
    case "ideas": {
      const xs = await generateIdeas({ count: Number(flag("n") ?? 6), topic: flag("topic"), funnel: flag("funnel"), wild: flag("wild") ? Number(flag("wild")) : undefined });
      for (const x of xs) console.log(`\n[${x.id}] ${x.title} (${x.funnel}, ${x.effort}, ${x.bet})\n  Hook: ${x.hook}\n  ${x.concept}\n  Why: ${x.why}`);
      break;
    }
    case "claude-ideas": {
      const profileReq = await openRequest("profile");
      if (profileReq && !(await openRequest("ideas"))) {
        console.log("The open request is to update the profile, not ideas: run `npm run plan -- claude-profile`.");
        break;
      }
      const req = await openRequest("ideas");
      const topic = flag("topic") ?? req?.topic ?? "";
      const count = req?.count ?? 6;
      console.log(`# Open request
${req ? JSON.stringify(req, null, 2) : "(none: the user asked in the chat directly; default to 6 ideas, wild 0.3)"}

${await ideaInput(topic)}

# Brand file
${await brandContext()}

# Playbook
${await playbook()}

# Task
${IDEA_TASK({ count, topic: topic || undefined, funnel: req?.funnel, wild: req?.wild ?? 0.3 })}

Every field in ${LANG_NAME}. Save the ideas as JSON and run: npm run plan -- add-ideas <file.json>${req ? ` --request ${req.id}` : ""}
# JSON shape (array)
${IDEA_SHAPE}`);
      break;
    }
    case "add-ideas": {
      if (!a1) throw new Error("Usage: add-ideas <file.json>");
      const raw = JSON.parse(await fsp.readFile(a1, "utf8"));
      const xs = await addIdeas(Array.isArray(raw) ? raw : raw.ideas, flag("engine") ?? "claude", flag("request"));
      for (const x of xs) console.log(`+ [${x.id}] ${x.title}`);
      break;
    }
    case "vote":
      await vote(a1, a2 === "up" ? 1 : a2 === "down" ? -1 : 0);
      console.log("Saved.");
      break;
    case "make": {
      const v = await makeVideo(a1);
      console.log(`Video ${v.id}: http://localhost:4500/#/video/v/${v.id}`);
      break;
    }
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
