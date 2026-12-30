/**
 * Video Lab CLI (the editing half of Labs).  npm run edit -- <command>
 *
 *   npm run lab:cli -- <command> [args]
 *
 *   new "<title>" [--template …] [--hook "..."] [--funnel tofu|mofu|bofu] [--framework results-first|contrarian|rehook|speedrun]
 *   script <id>                        print the script as a teleprompter (with beat guides)
 *   ingest <id> <file...> [--kind camera|screen|broll|audio]
 *   prep <id> [--force]                transcript (word timestamps), scenes, posters
 *   autocut <id> [--gap 350] [--keep-fillers]
 *   check <id>                         retention score against brand/PLAYBOOK.md
 *   render <id> [--format vertical|horizontal|site|square|all] [--variants] [--cover]   (default: the video's own format)
 *   status <id> <status>
 *   list
 *
 *   start <id>                         begin a project created in the monitor: print the brief + files, ingest footage, transcribe
 *   preview <id>                       fast half-res render for the monitor (exports/_preview.mp4)
 *   option-still <id> <sec> <name.jpg> [--set path=value …]        one frame with overrides (option previews)
 *   option-clip <id> <fromSec> <toSec> <name.mp4> [--set path=value …]  short clip with overrides
 *   log <id> "<text>" [--kind step|done|warn]   show progress in the monitor
 *   ask <id> <decision.json>           ask the user to pick an option in the monitor
 *   answers <id>                       answered decisions, questions the user removed, open notes
 *   instagram [sync|posted <id> <url>|unpost <id> <platform>]   Results: the posts' numbers (synced), or mark a video posted
 *   timeline <id> [done]               the user's timeline hand-off (note + what changed); done closes it
 *   edit <id> '<op json>' [--label …]  edit the timeline with the editor's own commands (src/lab/ops.ts); undoable
 *   undo|redo|history <id>             the shared undo history (user + Claude)
 *   note <id> resolve <noteId>
 *   rules                              how this creator likes their videos edited (memory/editing.md)
 *   rules picks [<id>]                 everything they picked, turned down and wrote: what the rules are learned from
 *   rules add "<rule>" --kind always|like|avoid [--from <id>]   remember a rule for every next video
 *   script-text <id> <footageId> "<script>"   captions spelled exactly like a known script (voice-overs): keeps the ASR timing
 *
 *   moves [<name>]                     every graphic by name: what it does, when to use it, a working example
 *   moves <name> --try <id> --at <sec> [--set <prop>=<value> …]   a short clip of it on the real video (nothing is saved)
 *   onbeat <id> [--apply] [--max 250]  which clip cuts miss the music's beat; --apply moves them (never through a word)
 *
 *   speed <id> <clip#> <factor>      play a clip faster/slower (renders a speed copy from the original; 1 = original)
 *   analyze <id> [--force] [--footage <fid>]   energy envelope + face track per footage, beat grid of the music
 *   voice <id> [--preset broadcast|natural|level|off] [--footage <fid>] [--ask]   voice enhancement (A/B decision with --ask)
 *   beats <assetId> [--force]          beat grid / downbeats / drops of a music asset
 *
 *   review <id> [--file <mp4>]         Gemini watches the edit: predicted retention + timestamped fixes (as monitor notes)
 *   scout <id> [--footage <fid>]       Gemini watches the raw footage: best takes, bad moments, emphasis, B-roll/element ideas
 *   hooks <id>                         Gemini ranks the hook variants (first 4 s of each)
 *   index <assetId…> | --all           Gemini describes your own B-roll clips (what's in them, usable moments)
 *
 *   element "<what>" [--style glass|clay|chrome|sticker|product] [--as <id>] [--count 3] [--ref <image>] [--animate]
 *                                      premium element via Higgsfield (transparent PNG / alpha WebM) into the library
 *   element ["title"] --file <photo> [--as <id>]   your own photo/logo → element (subject cut out locally, free)
 *
 *   kit [--force]                      build the sound kit (CC0 Freesound) into the library
 *   asset search <pixabay-video|pixabay-image|freesound-sfx|freesound-music> "<query>"
 *   asset add <provider> <id> [--as <assetId>]   (search first; adds a result by its provider id)
 *   asset emoji <fluent|noto> "<name or emoji>"
 *   asset import <file> --type video|image|sticker|lottie|sfx|music [--source pexels] [--url …] [--author …]
 *   asset list [--type …]
 */
import { speedClip } from "./lib/speed";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { Decision } from "../src/lab/review";
import { ask, loadReview, log, setNoteResolved } from "./lib/review";
import { addPostLink, removePostLink, syncAndLink } from "./lib/instagram";
import { igConnected, loadIg, watchPct } from "../../shared/instagram.ts";
import { computeClips } from "../src/lab/edit";
import { closeHandoff, describeTracks, loadHandoff, ensureBase } from "./lib/handoff";
import { commitEdit, loadHistory, redoEdit, undoEdit } from "./lib/history";
import { applyOps, opLabel, type Op } from "../src/lab/ops";
import { MOVES, findMove } from "../src/lab/moves";
import { ON_BEAT_MS, beatCuts, projectBeats } from "../src/lab/onbeat";
import { analyze } from "../src/lab/retention";
import { FRAMEWORKS, FUNNEL, FUNNELS, emptyScript } from "../src/lab/strategy";
import { FORMATS, Project as ProjectSchema, STATUSES, TEMPLATES, type Project, type Word } from "../src/lab/schema";
import { bodyDurationMs } from "../src/lab/timeline";
import { SOUND_ROLES, kitId, type SoundRole } from "../brand/sound";
import { referencedAssets } from "../src/lab/sound";
import { addCandidate, assetsFor, fluentCandidate, freesoundById, pixabayById, importLocal, loadLibrary, notoCandidate, searchFreesound, searchPixabay, upsertAsset } from "./lib/library";
import { jobsFor, renderCover, renderFrame, renderProject } from "./lib/render";
import { analyzeFootage, analyzeMusic, loadAnalysis } from "./lib/analyze";
import { enhanceVoice, voiceSamples, type VoicePreset } from "./lib/voice";
import { matchGrades, rawOf, skinTone, type Rgb } from "./lib/color";
import { HOOK_PROMPT, HOOK_SCHEMA, INDEX_PROMPT, INDEX_SCHEMA, REVIEW_PROMPT, REVIEW_SCHEMA, SCOUT_PROMPT, SCOUT_SCHEMA, askVideos, geminiModel, projectContext, uploadVideo, type HookRank, type Index, type Review, type Scout } from "./lib/gemini";
import { elementFromImage, generateElement } from "./lib/higgsfield";
import { replaceGeminiNotes } from "./lib/review";
import { RULES_FILE, RULE_KINDS, addRule, gatherPicks, readRules, rulesText, type RuleKind } from "./lib/rules";
import { ELEMENT_STYLES, type ElementStyle } from "../brand/elements";
import { t } from "../../shared/i18n.ts";
import { tool } from "../../shared/platform.ts";
import { stat, mkdir, writeFile } from "node:fs/promises";
import { FOOTAGE_ROOT, REPO, exec, footageRel, probe, conform, createProject, exportsDir, inboxDir, ingest, listInbox, readBrief, listProjects, loadProject, loadTranscripts, prep, projectDir, saveProject, saveTranscript } from "./lib/store";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    template: { type: "string" },
    funnel: { type: "string" },
    framework: { type: "string" },
    hook: { type: "string" },
    kind: { type: "string" },
    force: { type: "boolean" },
    gap: { type: "string" },
    "keep-fillers": { type: "boolean" },
    format: { type: "string" },
    variants: { type: "boolean" },
    cover: { type: "boolean" },
    as: { type: "string" },
    type: { type: "string" },
    source: { type: "string" },
    url: { type: "string" },
    author: { type: "string" },
    tags: { type: "string" },
    set: { type: "string", multiple: true },
    preset: { type: "string" },
    footage: { type: "string" },
    ask: { type: "boolean" },
    style: { type: "string" },
    count: { type: "string" },
    ref: { type: "string" },
    animate: { type: "boolean" },
    quality: { type: "string" },
    file: { type: "string" },
    label: { type: "string" },
    "no-ripple": { type: "boolean" },
    all: { type: "boolean" },
    voice: { type: "string" },
    strength: { type: "string" },
    off: { type: "boolean" },
    from: { type: "string" },
    at: { type: "string" },
    try: { type: "string" },
    apply: { type: "boolean" },
    max: { type: "string" },
  },
});
const [cmd, ...args] = positionals;
const sec = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const fail = (msg: string): never => {
  console.error(msg);
  process.exit(1);
};

/** Apply `path=value` overrides (value parsed as JSON when possible) to a copy of the project. */
const withOverrides = (p: Project, sets: string[]): Project => {
  const next = structuredClone(p) as Record<string, unknown>;
  for (const kv of sets) {
    const i = kv.indexOf("=");
    const keys = kv.slice(0, i).split(".");
    let v: unknown = kv.slice(i + 1);
    try {
      v = JSON.parse(v as string);
    } catch {
      /* plain string */
    }
    let o = next as Record<string, unknown>;
    for (const k of keys.slice(0, -1)) o = (o[k] ??= {}) as Record<string, unknown>;
    o[keys[keys.length - 1]] = v;
  }
  return next as unknown as Project;
};

/** After footage arrives: enhance the voice (unless --voice off), then analyze energy + faces. */
/** The parts of a footage file that are in the edit (source ms); empty = not cut yet, use all of it. */
const usedRanges = (p: Project, fid: string): [number, number][] => p.clips.filter((c) => c.footageId === fid).map((c) => [c.inMs, c.outMs]);

const finishFootage = async (p: Project, ids: string[]) => {
  const preset = (values.voice ?? "broadcast") as VoicePreset;
  if (preset !== "off") {
    const footage = [];
    for (const f of p.footage) {
      const talks = ids.includes(f.id) && (f.kind === "camera" || f.kind === "audio");
      footage.push(talks ? await enhanceVoice(f, f.kind === "audio" ? "natural" : preset, (m) => void log(p.id, m)) : f);
    }
    p = await saveProject({ ...p, footage });
  }
  for (const fid of ids) await analyzeFootage(p, { only: fid, log: (m) => void log(p.id, m) });
  return p;
};

const secs = (x: number) => `${x.toFixed(1)}s`;

/** A fresh half-res preview of the current edit (re-rendered only when the project changed since). */
const freshPreview = async (p: Project) => {
  const out = path.join(exportsDir(p.id), "_preview.mp4");
  const [pv, pj] = await Promise.all([stat(out).catch(() => null), stat(path.join(projectDir(p.id), "project.json"))]);
  if (pv && pv.mtimeMs > pj.mtimeMs) return out;
  await log(p.id, "Rendering a fresh preview for Gemini…");
  return renderProject(p, { format: p.format, preview: true });
};

const saveGemini = async (id: string, name: string, data: unknown) => {
  const dir = path.join(projectDir(id), "gemini");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${name}-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.json`);
  await writeFile(file, JSON.stringify({ model: await geminiModel(), ...(data as object) }, null, 2) + "\n");
  return file;
};

/**
 * Spell the transcript like the script, keeping the ASR timing: words that match (LCS on the bare
 * letters) keep their times; script words in between share the time span of the mis-heard ones.
 */
const alignScript = (words: Word[], tokens: string[]): Word[] => {
  const key = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const a = words.map((w) => key(w.text));
  const b = tokens.map(key);
  const L = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) pairs.push([i++, j++]);
    else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  pairs.push([a.length, b.length]); // sentinel
  const out: Word[] = [];
  let pi = 0, pj = 0; // next unconsumed heard word / script token
  for (const [mi, mj] of pairs) {
    const gap = tokens.slice(pj, mj);
    if (gap.length) {
      const from = words[pi]?.startMs ?? out[out.length - 1]?.endMs ?? 0;
      const to = (mi > pi ? words[mi - 1].endMs : words[mi]?.startMs) ?? from + 300 * gap.length;
      const step = Math.max(1, (to - from) / gap.length);
      gap.forEach((t, k) => out.push({ text: ` ${t}`, startMs: Math.round(from + k * step), endMs: Math.round(from + (k + 1) * step), confidence: 1 }));
    }
    if (mi < a.length) out.push({ ...words[mi], text: ` ${tokens[mj]}`, confidence: 1 });
    pi = mi + 1;
    pj = mj + 1;
  }
  return out;
};

const commands: Record<string, () => Promise<void>> = {
  async new() {
    const title = args[0] ?? fail('usage: new "<title>"');
    const template = (values.template ?? "TalkingHeadShort") as Project["template"];
    if (!TEMPLATES.includes(template)) fail(`template must be one of ${TEMPLATES.join(", ")}`);
    const funnel = (values.funnel ?? "tofu") as Project["strategy"]["funnel"];
    if (!FUNNELS.includes(funnel)) fail(`funnel must be one of ${FUNNELS.join(", ")}`);
    const framework = values.framework ?? "freeform";
    if (framework !== "freeform" && !FRAMEWORKS.some((f) => f.id === framework)) fail(`framework must be one of ${FRAMEWORKS.map((f) => f.id).join(", ")}`);
    const p = await createProject(title, {
      template,
      status: framework !== "freeform" ? "script" : "idea",
      strategy: { funnel, framework, script: emptyScript(framework) },
      overlays: values.hook ? ({ hook: { text: values.hook } } as Project["overlays"]) : undefined,
    } as Partial<Project>);
    await log(p.id, `Created “${title}” (${funnel.toUpperCase()}, ${framework})`, "done");
    console.log(`Created ${p.id}\n  project: projects/${p.id}/project.json\n  footage: ${path.join(FOOTAGE_ROOT, p.id, "raw")}/`);
  },

  async ingest() {
    const [id, ...files] = args;
    if (!id || !files.length) fail("usage: ingest <id> <file...>");
    const before = new Set((await loadProject(id)).footage.map((f) => f.id));
    let p = await ingest(await loadProject(id), files, values.kind as Project["footage"][number]["kind"]);
    p = await finishFootage(p, p.footage.filter((f) => !before.has(f.id)).map((f) => f.id));
    await log(id, `Added footage: ${files.map((f) => path.basename(f)).join(", ")}`, "done");
    for (const f of p.footage) console.log(`  ${f.id.padEnd(24)} ${f.kind.padEnd(7)} ${sec(f.durationMs).padStart(7)}  ${f.width ?? "-"}x${f.height ?? "-"}`);
  },

  async prep() {
    const p = await loadProject(args[0] ?? fail("usage: prep <id>"));
    await log(p.id, "Transcribing and detecting scenes…");
    await prep(p, { force: values.force, log: (s) => void log(p.id, s) });
    await analyzeFootage(p, { force: values.force, log: (s) => void log(p.id, s) });
    await log(p.id, "Transcript, scenes, energy and face track ready", "done");
    console.log("Prepared.");
  },

  async autocut() {
    const p = await loadProject(args[0] ?? fail("usage: autocut <id>"));
    if (p.cut.manual && !values.force) fail("The user arranged the clips on the timeline (cut.manual). Edit project.clips directly, or --force to throw their cut away.");
    const transcripts = await loadTranscripts(p);
    const before = bodyDurationMs(p);
    const cut = { ...p.cut, auto: true, maxGapMs: Number(values.gap ?? p.cut.maxGapMs), removeFillers: !values["keep-fillers"] };
    const clips = computeClips({ ...p, cut }, transcripts);
    const next = await saveProject({ ...p, cut, clips, status: p.status === "filmed" ? "editing" : p.status });
    await log(p.id, `Auto-cut: ${sec(before)} → ${sec(bodyDurationMs(next))} (${clips.length} clips)`, "done");
    console.log(`${clips.length} clips · ${sec(before)} → ${sec(bodyDurationMs(next))}`);
  },

  async script() {
    const p = await loadProject(args[0] ?? fail("usage: script <id>"));
    const fw = FRAMEWORKS.find((f) => f.id === p.strategy.framework);
    const f = FUNNEL[p.strategy.funnel];
    console.log(`${p.title}\n${f.name}: ${f.goal}\nCTA style: ${f.cta}\n`);
    if (p.overlays.hook) console.log(`HOOK (on screen): ${p.overlays.hook.text}\n`);
    if (!fw) return console.log("No framework set. Use --framework when creating, or the dashboard Strategy tab.");
    for (const b of fw.beats) {
      const line = p.strategy.script.find((l) => l.beat === b.id)?.text.trim();
      console.log(`[${b.label}] ~${b.seconds}s`);
      console.log(line ? `  ${line}` : `  (${b.guide} e.g. „${b.example}“)`);
    }
  },

  async check() {
    const p = await loadProject(args[0] ?? fail("usage: check <id>"));
    const { score, checks, credits } = analyze(p, await loadTranscripts(p), await assetsFor(referencedAssets(p)), await loadAnalysis(p));
    const icon = { ok: "✓", warn: "!", fail: "✗" } as const;
    console.log(`Retention score: ${score}/100  (${p.title})\n`);
    await log(p.id, `Retention check: ${score}/100${checks.filter((c) => c.level !== "ok").length ? ` · ${checks.filter((c) => c.level !== "ok").length} to improve` : ""}`, score >= 85 ? "done" : "warn");
    for (const c of checks) console.log(`  ${icon[c.level]} ${c.title}${c.detail ? `\n      ${c.detail}` : ""}`);
    if (credits.length) console.log(`\nCredits for the post caption:\n${credits.map((c) => `  ${c}`).join("\n")}`);
  },

  async render() {
    const p = await loadProject(args[0] ?? fail("usage: render <id>"));
    const fmt = values.format ?? p.format;
    const formats = (fmt === "all" ? p.outputs : fmt.split(",")) as Project["outputs"];
    for (const f of formats) if (!FORMATS.includes(f)) fail(`format must be one of ${FORMATS.join(", ")}, all`);
    await log(p.id, `Rendering ${formats.join(" + ")}${values.variants ? " with hook variants" : ""}…`);
    for (const job of jobsFor(p, formats, Boolean(values.variants))) {
      let last = -1;
      const out = await renderProject(p, job, (x) => {
        const pct = Math.floor(x * 10) * 10;
        if (pct !== last) process.stdout.write(`\r  ${job.format}${job.variant ? ` hook${job.variant}` : ""}: ${pct}%`);
        last = pct;
      });
      console.log(`\n  → ${out}`);
      await log(p.id, `Rendered ${path.basename(out)}`, "done");
    }
    if (values.cover) console.log(`  cover → ${await renderCover(p)}`);
  },

  async status() {
    const [id, status] = args;
    if (!STATUSES.includes(status as Project["status"])) fail(`status must be one of ${STATUSES.join(", ")}`);
    await saveProject({ ...(await loadProject(id)), status: status as Project["status"] });
    console.log(`${id} → ${status}`);
  },

  async kit() {
    const lib = await loadLibrary();
    for (const [role, def] of Object.entries(SOUND_ROLES) as [SoundRole, (typeof SOUND_ROLES)[SoundRole]][]) {
      if (!values.force && lib.some((a) => a.id === kitId(role))) {
        console.log(`  ${role.padEnd(8)} (exists)`);
        continue;
      }
      const results = await searchFreesound(def.query, "sfx", { minSeconds: def.seconds[0], maxSeconds: def.seconds[1], sort: "downloads_desc" });
      const score = (c: (typeof results)[number]) => Number(c.meta?.rating ?? 0) * Math.log10(Number(c.meta?.downloads ?? 0) + 10);
      // Must mention the role's keywords (name or tags); then rank by rating × popularity.
      const words = def.query.toLowerCase().split(" ");
      const hits = (c: (typeof results)[number]) => words.filter((w) => `${c.title} ${c.tags.join(" ")}`.toLowerCase().includes(w)).length;
      const pick = results
        .filter((c) => !lib.some((a) => a.sourceUrl === c.pageUrl)) // one sound per role
        .filter((c) => Number(c.meta?.rating ?? 0) >= 3.5 && hits(c) >= Math.min(2, words.length))
        .sort((x, y) => hits(y) - hits(x) || score(y) - score(x))[0];
      if (!pick) {
        console.log(`  ${role.padEnd(8)} no CC0 result for "${def.query}"`);
        continue;
      }
      const a = await addCandidate(pick, { id: kitId(role), tags: ["kit", role] });
      console.log(`  ${role.padEnd(8)} ${a.title} · ${(a.durationMs! / 1000).toFixed(2)}s · ★${Number(pick.meta?.rating).toFixed(1)} · ${pick.meta?.downloads} dl · by ${a.author}`);
    }
  },

  async asset() {
    const [sub, a1, a2] = args;
    if (sub === "search") {
      const [prov, kind] = (a1 ?? "").split("-");
      const q = a2 ?? fail('usage: asset search pixabay-video "query"');
      const res =
        prov === "pixabay" ? await searchPixabay(q, kind as "video" | "image", { vertical: true }) : prov === "freesound" ? await searchFreesound(q, kind as "sfx" | "music") : fail("provider: pixabay-video|pixabay-image|freesound-sfx|freesound-music");
      for (const c of res.slice(0, 15))
        console.log(`  ${c.id.padEnd(9)} ${(c.durationMs ? (c.durationMs / 1000).toFixed(1) + "s" : "").padStart(6)} ${c.width ? `${c.width}x${c.height}` : ""} ${c.license.name.padEnd(22)} ${c.title} [${c.tags.slice(0, 5).join(", ")}]`);
      return;
    }
    if (sub === "add") {
      const [prov, kind] = (a1 ?? "").split("-");
      const pid = a2 ?? fail("usage: asset add pixabay-video <id>");
      const c =
        prov === "pixabay" ? await pixabayById(pid, kind as "video" | "image") : prov === "freesound" ? await freesoundById(pid, kind as "sfx" | "music") : fail("provider: pixabay-video|pixabay-image|freesound-sfx|freesound-music");
      if (!c) fail(`Not found: ${a1} ${pid}`);
      const asset = await addCandidate(c, { id: values.as, tags: values.tags?.split(",") });
      return console.log(`Added ${asset.id} (${asset.license.name}${asset.durationMs ? `, ${(asset.durationMs / 1000).toFixed(1)}s` : ""})`);
    }
    if (sub === "emoji") {
      const c = a1 === "noto" ? notoCandidate(a2 ?? fail("emoji?")) : fluentCandidate(a2 ?? fail("name?"));
      const asset = await addCandidate(c, { id: values.as });
      return console.log(`Added ${asset.id} (${asset.license.name})`);
    }
    if (sub === "import") {
      const asset = await importLocal(a1 ?? fail("usage: asset import <file> --type video"), {
        type: (values.type ?? fail("--type required")) as never,
        source: values.source as never,
        sourceUrl: values.url,
        author: values.author,
        tags: values.tags?.split(","),
        id: values.as,
      });
      return console.log(`Added ${asset.id} (${asset.license.name})`);
    }
    if (sub === "list" || !sub) {
      for (const a of (await loadLibrary()).filter((x) => !values.type || x.type === values.type))
        console.log(`  ${a.type.padEnd(7)} ${a.id.padEnd(44)} ${(a.durationMs ? (a.durationMs / 1000).toFixed(1) + "s" : "").padStart(6)}  ${a.license.name}`);
      return;
    }
    fail("asset search|add|emoji|import|list");
  },

  async analyze() {
    const p = await loadProject(args[0] ?? fail("usage: analyze <id> [--force] [--footage <fid>]"));
    await log(p.id, "Analyzing footage (energy, face) and music (beats)…");
    await analyzeFootage(p, { force: values.force, only: values.footage, log: (m) => void log(p.id, m) });
    if (p.music?.asset) {
      const a = await analyzeMusic(p.music.asset, { force: values.force });
      console.log(`  music ${a.id}: ${a.music?.bpm} BPM, ${a.music?.beats.length} beats, drops at ${a.music?.drops.map((d) => secs(d / 1000)).join(", ") || "none"}`);
    }
    await log(p.id, `Analysis ready: rhythm engine ${p.director.engine === "rhythm" && !p.director.smooth ? "on" : "off"}, face tracking ${p.director.track ? "on" : "off"}`, "done");
  },

  async beats() {
    const a = await analyzeMusic(args[0] ?? fail("usage: beats <assetId>"), { force: values.force });
    console.log(`${a.id}: ${a.music?.bpm} BPM · ${a.music?.beats.length} beats · drops ${a.music?.drops.map((d) => secs(d / 1000)).join(", ") || "none"}`);
  },

  async voice() {
    let p = await loadProject(args[0] ?? fail("usage: voice <id> [--preset broadcast|natural|level|off] [--footage <fid>] [--ask]"));
    const preset = (values.preset ?? "broadcast") as VoicePreset;
    if (!["broadcast", "natural", "level", "off"].includes(preset)) fail("preset: broadcast | natural | level | off");
    const footage = [];
    for (const f of p.footage) {
      const pick = (!values.footage || f.id === values.footage) && (f.kind === "camera" || f.kind === "audio");
      footage.push(pick ? await enhanceVoice(f, preset, (m) => void log(p.id, m), usedRanges(p, f.id)) : f);
    }
    p = await saveProject({ ...p, footage });
    for (const f of p.footage.filter((x) => x.voice)) console.log(`  ${f.id}: ${f.voice} → ${f.file}`);
    if (values.ask) {
      const f = p.footage.find((x) => x.voice && (!values.footage || x.id === values.footage)) ?? fail("nothing enhanced to compare");
      const dir = path.join(exportsDir(p.id), "voice");
      const { before, after } = await voiceSamples(f, dir, Math.max(0, (p.clips[0]?.inMs ?? 0)));
      const url = (abs: string) => `/footage/${footageRel(abs)}`;
      await ask(p.id, Decision.omit({ askedAt: true }).parse({
        id: `voice-${f.id}`,
        question: "Voice: keep the enhanced sound?",
        context: `Same 10 seconds. Enhanced = denoise, less boom, more presence, de-ess and compression (${f.voice}).`,
        recommended: "enhanced",
        options: [
          { id: "enhanced", label: `Enhanced (${f.voice})`, preview: { type: "audio", url: url(after) } },
          { id: "original", label: "Original recording", preview: { type: "audio", url: url(before) } },
        ],
      }));
      console.log("Asked in the monitor: voice A/B");
    }
  },

  async element() {
    if (values.file) {
      // Your own photo/logo → element (cut out locally, no credits).
      const a = await elementFromImage(values.file, { as: values.as, title: args[0] });
      return console.log(`${a.id}\n  file:    ${a.file}\n  preview: /footage/${a.thumb}`);
    }
    const what = args[0] ?? fail('usage: element "<what>" [--style glass|clay|chrome|sticker|product] [--as <id>] [--count 3] [--ref <image>] [--animate]   |   element ["title"] --file <photo.png> [--as <id>]');
    const style = (values.style ?? "glass") as ElementStyle;
    if (!(style in ELEMENT_STYLES)) fail(`style: ${Object.keys(ELEMENT_STYLES).join(" | ")}`);
    const made = await generateElement({
      what,
      style,
      as: values.as,
      variants: Number(values.count ?? 1),
      ref: values.ref,
      animate: values.animate,
      quality: values.quality as "low" | "medium" | "high" | undefined,
    });
    for (const a of made) console.log(`${a.id}\n  file:    ${a.file}\n  preview: /footage/${a.thumb}`);
  },

  async review() {
    const p = await loadProject(args[0] ?? fail("usage: review <id> [--file <mp4>]"));
    console.log(`Gemini model: ${await geminiModel()}`); // fails fast without GEMINI_API_KEY
    const t = await loadTranscripts(p);
    const file = values.file ?? (await freshPreview(p));
    await log(p.id, "Gemini is watching the edit…");
    const up = await uploadVideo(file, (m) => void log(p.id, m));
    const r = await askVideos<Review>([{ file: up, fps: 2 }], REVIEW_PROMPT(projectContext(p, t, await rulesText())), REVIEW_SCHEMA);
    const saved = await saveGemini(p.id, "review", r);
    const notes = r.issues.filter((x) => x.severity !== "low").map((x) => ({ atMs: Math.round(x.atSec * 1000), text: `[${x.severity} · ${x.fixKind}] ${x.what} → ${x.fix}` }));
    await replaceGeminiNotes(p.id, notes);
    await log(p.id, `Gemini review: hook ${r.hookScore}/10 · ${r.hold3s}% hold at 3 s · ${r.completion}% finish · ${notes.length} fix(es) as notes`, r.hookScore >= 7 && r.hold3s >= 65 ? "done" : "warn");
    console.log(`${r.verdict}\n\nHook ${r.hookScore}/10 · hold at 3 s ${r.hold3s}% · completion ${r.completion}%`);
    console.log(`Retention: ${r.curve.map((c) => `${secs(c.sec)} ${c.retention}%`).join(" · ")}`);
    console.log(`\nIssues:`);
    for (const x of r.issues) console.log(`  ${secs(x.atSec)}–${secs(x.endSec)} [${x.severity}/${x.category}] ${x.what}\n      why: ${x.why}\n      fix (${x.fixKind}): ${x.fix}`);
    console.log(`\nStrengths:\n${r.strengths.map((x) => `  + ${x}`).join("\n")}\n\n→ ${saved}`);
  },

  async scout() {
    const p = await loadProject(args[0] ?? fail("usage: scout <id> [--footage <fid>]"));
    console.log(`Gemini model: ${await geminiModel()}`);
    const t = await loadTranscripts(p);
    for (const f of p.footage.filter((x) => (x.kind === "camera" || x.kind === "broll") && (!values.footage || x.id === values.footage))) {
      await log(p.id, `Gemini is watching the raw footage ${f.id}…`);
      const up = await uploadVideo(path.join(FOOTAGE_ROOT, f.original ?? f.file), (m) => void log(p.id, m));
      const r = await askVideos<Scout>([{ file: up, fps: 1 }], SCOUT_PROMPT(projectContext({ ...p, clips: [] }, t)), SCOUT_SCHEMA);
      const saved = await saveGemini(p.id, `scout-${f.id}`, r);
      await log(p.id, `Gemini scouted ${f.id}: ${r.takes.length} take(s), ${r.badMoments.length} moment(s) to avoid, ${r.brollSlots.length} B-roll + ${r.elementIdeas.length} element idea(s)`, "done");
      console.log(`\n${f.id}: ${r.summary}\nFraming: ${r.framing}`);
      console.log(`Takes:\n${r.takes.map((x) => `  ${secs(x.startSec)}–${secs(x.endSec)} q${x.quality} e${x.energy}  ${x.note}`).join("\n")}`);
      console.log(`Avoid:\n${r.badMoments.map((x) => `  ${secs(x.atSec)}–${secs(x.endSec)} ${x.kind}: ${x.note}`).join("\n") || "  (none)"}`);
      console.log(`Emphasis: ${r.emphasis.map((x) => `„${x.word}“ @${secs(x.atSec)}`).join(", ") || "(none)"}`);
      console.log(`B-roll:\n${r.brollSlots.map((x) => `  ${secs(x.atSec)}–${secs(x.endSec)} ${x.show}`).join("\n") || "  (none)"}`);
      console.log(`Elements:\n${r.elementIdeas.map((x) => `  ${secs(x.atSec)}–${secs(x.endSec)} ${x.element}`).join("\n") || "  (none)"}\n→ ${saved}`);
    }
  },

  async hooks() {
    const p = await loadProject(args[0] ?? fail("usage: hooks <id>"));
    console.log(`Gemini model: ${await geminiModel()}`);
    const hooks = p.overlays.hook ? [p.overlays.hook.text, ...p.overlays.hook.variants] : [];
    if (hooks.length < 2) fail("Need overlays.hook.variants (2+ hooks) to compare.");
    await log(p.id, `Rendering ${hooks.length} hook openings for Gemini…`);
    const clips = [];
    for (const [i, h] of hooks.entries()) {
      const out = await renderProject(p, { format: p.format, preview: true, hook: h, name: `_hook${i + 1}.mp4`, frameRange: [0, 4 * 30 - 1] });
      clips.push({ file: await uploadVideo(out), label: `Clip ${i + 1} (hook: "${h}")`, fps: 3 });
    }
    const r = await askVideos<HookRank>(clips, HOOK_PROMPT(projectContext(p, await loadTranscripts(p)), hooks.length), HOOK_SCHEMA);
    await saveGemini(p.id, "hooks", { hooks, ...r });
    const best = r.ranking.sort((a, b) => b.score - a.score)[0];
    await log(p.id, `Gemini's hook pick: „${hooks[best.index - 1]}“ (${best.score}/10)`, "done");
    for (const x of r.ranking) console.log(`  ${x.score}/10  #${x.index} „${hooks[x.index - 1]}“\n        ${x.why}`);
    console.log(`\n${r.advice}`);
  },

  async index() {
    console.log(`Gemini model: ${await geminiModel()}`);
    const lib = await loadLibrary();
    const picked = values.all ? lib.filter((a) => a.type === "video" && (a.source === "local" || a.source === "pexels") && !a.ai) : lib.filter((a) => args.includes(a.id));
    if (!picked.length) fail("usage: index <assetId…> | --all   (own/Pexels video clips without an index)");
    for (const a of picked) {
      const up = await uploadVideo(path.join(FOOTAGE_ROOT, a.file));
      const r = await askVideos<Index>([{ file: up, fps: 1 }], INDEX_PROMPT, INDEX_SCHEMA);
      await upsertAsset({ ...a, tags: [...new Set([...a.tags, ...r.tags])], ai: { summary: r.summary, tags: r.tags, quality: r.quality, moments: r.moments.map((m) => ({ startMs: Math.round(m.startSec * 1000), endMs: Math.round(m.endSec * 1000), text: m.text, quality: m.quality })) } });
      console.log(`${a.id} (q${r.quality}): ${r.summary}\n${r.moments.map((m) => `  ${secs(m.startSec)}–${secs(m.endSec)} ${m.text}`).join("\n")}`);
    }
  },

  async start() {
    const id = args[0] ?? fail("usage: start <id>   (see `lab list`)");
    let p = await loadProject(id);
    const brief = await readBrief(id);
    const inbox = await listInbox(id);
    console.log(`\n${brief || "(no brief)"}\n`);
    const rules = await rulesText();
    console.log(rules ? `How this creator likes their videos edited (follow these; the brief wins if it says otherwise):\n${rules}\n` : "No editing rules saved yet: `lab rules picks` shows what they picked before.\n");
    console.log(`Files in ${inboxDir(id)}:`);
    for (const f of inbox) console.log(`  ${f.kind.padEnd(8)} ${(f.size / 1e6).toFixed(1).padStart(7)} MB  ${f.name}`);
    if (!inbox.length) console.log("  (none)");

    // Footage: every video/audio in the inbox that isn't ingested yet (matched by original file name).
    const done = new Set(p.footage.map((f) => f.source ?? ""));
    const media = inbox.filter((f) => (f.kind === "video" || f.kind === "audio") && !done.has(f.name));
    if (media.length) {
      await log(id, `Claude started: importing ${media.length} footage file(s)…`);
      const added: string[] = [];
      for (const f of media) {
        p = await ingest(p, [path.join(inboxDir(id), f.name)], f.kind === "audio" ? "audio" : undefined);
        const last = p.footage[p.footage.length - 1];
        added.push(last.id);
        p = await saveProject({ ...p, footage: p.footage.map((x) => (x.id === last.id ? { ...x, source: f.name } : x)) });
        console.log(`  imported ${f.name} → ${last.id} (${(last.durationMs / 1000).toFixed(1)} s)`);
      }
      await log(id, "Enhancing the voice and analyzing the footage…");
      p = await finishFootage(p, added);
      await log(id, "Transcribing…");
      await prep(p, { log: (m) => void log(id, m) });
      await log(id, "Footage imported and transcribed", "done");
    }
    const others = inbox.filter((f) => f.kind !== "video" && f.kind !== "audio");
    if (others.length) console.log(`\nOther files to use (read/view them directly):\n${others.map((f) => `  ${path.join(inboxDir(id), f.name)}`).join("\n")}`);
    const t = await loadTranscripts(p);
    for (const f of p.footage) if (t[f.id]) console.log(`\nTranscript ${f.id}:\n  ${t[f.id].map((w) => w.text.trim()).join(" ")}`);
  },

  async conform() {
    const p = await loadProject(args[0] ?? fail("usage: conform <id>"));
    const footage = [];
    for (const f of p.footage) {
      if (f.kind === "audio" || f.file.endsWith(".cfr.mp4")) {
        footage.push(f);
        continue;
      }
      const abs = path.join(FOOTAGE_ROOT, f.file);
      const out = await conform(abs, (s) => void log(p.id, s));
      const info = out === abs ? null : await probe(out);
      footage.push(info ? { ...f, file: footageRel(out), fps: info.fps ?? 30, width: info.width, height: info.height } : f);
      console.log(`  ${f.id}: ${out === abs ? "already smooth" : "smoothed → " + path.basename(out)}`);
    }
    await saveProject({ ...p, footage });
  },

  /** Attach a separate microphone recording to every clip it belongs to (matched and synced by sound). */
  /** Play clip N (1-based) at a speed: renders a speed copy from the original recording (scripts/lib/speed.ts). */
  async speed() {
    const [id, n, factor] = args;
    if (!id || !n || !factor) fail("usage: speed <id> <clip#> <factor>   (×0.25 … ×4, 1 = original)");
    const p = await loadProject(id);
    await ensureBase(p);
    const next = await speedClip(p, Number(n) - 1, Number(factor));
    await commitEdit(p, next, "claude", t("Clip {n} speed: ×{factor}", { n, factor }));
    await log(id, t("Clip {n} is now at speed ×{factor}", { n, factor }), "done");
    console.log(`clip ${n} → ×${factor}`);
  },

  async mic() {
    let p = await loadProject(args[0] ?? fail("usage: mic <id> [recording…] [--off]   (default: the project's audio files)"));
    if (values.off) {
      const footage = [];
      for (const f of p.footage) footage.push(f.mic ? (f.voice ? await enhanceVoice({ ...f, mic: undefined }, f.voice, (m) => void log(p.id, m), usedRanges(p, f.id)) : { ...f, mic: undefined }) : f);
      await saveProject({ ...p, footage });
      return console.log("Back to the camera's own sound.");
    }
    const recs = args.length > 1 ? args.slice(1).map((x) => path.resolve(x)) : (await Promise.all(p.footage.filter((f) => f.kind === "audio").map((f) => rawOf(f)))).filter((x): x is string => Boolean(x));
    if (!recs.length) fail("No recordings: pass the files, or ingest them as audio first.");
    const footage = [];
    for (const f of p.footage) {
      const raw = f.kind === "camera" ? await rawOf(f) : undefined;
      if (!raw) {
        footage.push(f);
        continue;
      }
      const { stdout } = await exec(tool("uv"), ["run", "--quiet", "--python", "3.12", "--with", "numpy", path.join(REPO, "scripts/sync.py"), raw, ...recs], { maxBuffer: 16 * 1024 * 1024 });
      const m = JSON.parse(stdout) as { rec: string | null; offsetMs: number; score: number };
      if (!m.rec || m.score < 0.15) {
        console.log(`  ${f.id.padEnd(12)} no recording (best score ${m.score}): keeps the camera's sound`);
        footage.push(f.mic ? { ...f, mic: undefined } : f);
        continue;
      }
      const mic = raw.replace(/\.[^.]+$/, ".mic.m4a");
      const shift = m.offsetMs >= 0 ? `atrim=start=${m.offsetMs / 1000},asetpts=PTS-STARTPTS,apad` : `adelay=${Math.round(-m.offsetMs)}:all=1,apad`;
      await exec("ffmpeg", ["-v", "error", "-y", "-i", m.rec, "-vn", "-af", shift, "-t", String(f.durationMs / 1000), "-ac", "1", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", mic]);
      console.log(`  ${f.id.padEnd(12)} ← ${path.basename(m.rec)} @ ${(m.offsetMs / 1000).toFixed(3)}s (score ${m.score})`);
      const next = { ...f, mic: footageRel(mic) };
      footage.push(await enhanceVoice(next, f.voice ?? "broadcast", (x) => void log(p.id, x), usedRanges(p, f.id)));
    }
    p = await saveProject({ ...p, footage });
    await log(p.id, t("Sound from the external mic: {n} clips", { n: p.footage.filter((f) => f.mic).length }), "done");
  },

  /** Same look in every clip: HDR → standard color, then white balance and exposure matched on the speaker's skin. */
  async match() {
    let p = await loadProject(args[0] ?? fail("usage: match <id> [--strength 0..1]   (0 = only convert HDR, default 0.8)"));
    const strength = Number(values.strength ?? 0.8);
    const analysis = await loadAnalysis(p);
    const cams: { f: Project["footage"][number]; raw: string }[] = [];
    // Only the takes in the cut (re-encoding unused takes from the camera originals can take many minutes); --all for every take.
    const used = new Set(p.clips.map((c) => c.footageId));
    for (const f of p.footage) {
      if (!values.all && used.size && !used.has(f.id)) continue;
      const raw = f.kind === "camera" ? await rawOf(f) : undefined;
      if (raw) cams.push({ f, raw });
    }
    await log(p.id, t("Matching colours across {n} clips…", { n: cams.length }));
    const skin: Record<string, Rgb> = {};
    for (const { f, raw } of cams) {
      const c = await skinTone(raw, analysis[f.id]);
      if (c) skin[f.id] = c;
    }
    const { target, grades } = Object.keys(skin).length >= 2 && strength > 0 ? matchGrades(skin, strength) : { target: undefined, grades: {} as ReturnType<typeof matchGrades>["grades"] };
    const footage = [];
    for (const f of p.footage) {
      const cam = cams.find((x) => x.f.id === f.id);
      if (!cam) {
        footage.push(f);
        continue;
      }
      const grade = grades[f.id];
      const out = await conform(cam.raw, (m) => void log(p.id, m), grade);
      const info = await probe(out);
      let next: Project["footage"][number] = { ...f, file: footageRel(out), original: undefined, voice: undefined, grade, fps: info.fps, width: info.width, height: info.height };
      if (f.voice) next = await enhanceVoice(next, f.voice, (m) => void log(p.id, m), usedRanges(p, f.id));
      footage.push(next);
      const s = skin[f.id];
      console.log(`  ${f.id.padEnd(12)} skin ${s ? s.map((x) => Math.round(x)).join(",").padEnd(12) : "(no face)   "} ${grade ? `gains ${grade.r.toFixed(2)}/${grade.g.toFixed(2)}/${grade.b.toFixed(2)} gamma ${grade.gamma.toFixed(2)}` : "unchanged"}`);
    }
    // Re-read before saving: this takes minutes and the timeline may have been edited meanwhile; only the footage changes.
    const now = await loadProject(p.id);
    const graded = new Map(footage.map((x) => [x.id, x]));
    p = await saveProject({ ...now, footage: now.footage.map((x) => graded.get(x.id) ?? x) });
    await log(p.id, t("Colours matched to the speaker’s skin") + (target ? ` (${t("target")} ${target.join(",")})` : ""), "done");
  },

  async "script-text"() {
    const [id, footageId, script] = args;
    if (!id || !footageId || !script) fail('usage: script-text <id> <footageId> "<script>"');
    const p = await loadProject(id);
    const words = (await loadTranscripts(p))[footageId] ?? fail(`no transcript for ${footageId}`);
    const tokens = script.split(/\s+/).filter(Boolean);
    const fixed = alignScript(words, tokens);
    const changed = fixed.filter((w, i) => w.text.trim() !== words[i]?.text.trim()).length;
    await saveTranscript(p.id, footageId, fixed);
    console.log(`Captions now follow the script (${changed} word(s) corrected).`);
  },

  async "option-still"() {
    const [id, sec, name] = args;
    if (!id || !sec || !name) fail("usage: option-still <id> <sec> <name.jpg> [--set path=value]");
    const p = withOverrides(await loadProject(id), values.set ?? []);
    console.log(`→ ${await renderFrame(p, Math.round(Number(sec) * 30), name)}`);
  },

  async "option-clip"() {
    const [id, from, to, name] = args;
    if (!id || !from || !to || !name) fail("usage: option-clip <id> <fromSec> <toSec> <name.mp4> [--set path=value]");
    const p = withOverrides(await loadProject(id), values.set ?? []);
    const out = await renderProject(p, { format: p.format, preview: true, name, frameRange: [Math.round(Number(from) * 30), Math.round(Number(to) * 30) - 1] });
    console.log(`→ ${out}`);
  },

  async preview() {
    const id = args[0] ?? fail("usage: preview <id>");
    await log(id, "Rendering preview…");
    const pr = await loadProject(id);
    const out = await renderProject(pr, { format: pr.format, preview: true });
    await log(id, "Preview ready", "done");
    console.log(`→ ${out}`);
  },

  async log() {
    const [id, text] = args;
    if (!id || !text) fail('usage: log <id> "text"');
    await log(id, text, (values.kind ?? "step") as "step" | "done" | "warn");
  },

  async ask() {
    const [id, file] = args;
    if (!id || !file) fail("usage: ask <id> <decision.json>");
    const raw = JSON.parse(await readFile(file, "utf8"));
    for (const d of Array.isArray(raw) ? raw : [raw]) {
      await ask(id, Decision.omit({ askedAt: true }).parse(d));
      console.log(`Asked: ${d.question} (${d.options.length} options)`);
    }
  },

  async instagram() {
    const [sub, id, x] = args;
    if (sub === "posted") {
      if (!id || !x) fail("usage: instagram posted <id> <post url>");
      await addPostLink(id, x);
      return console.log(`Marked as posted: ${x}`);
    }
    if (sub === "unpost") {
      if (!id || !x) fail("usage: instagram unpost <id> <instagram|tiktok|youtube|facebook|site>");
      await removePostLink(id, x);
      return console.log("Link removed");
    }
    if (sub === "sync") await syncAndLink();
    const d = loadIg();
    if (!igConnected()) console.log("Instagram isn't connected (Results page in the Videos tab, or INSTAGRAM_TOKEN in the workspace's .env).");
    if (d.account) console.log(`@${d.account.username} · ${d.account.followers ?? "?"} followers · synced ${d.syncedAt ?? "never"}${d.error ? ` · last error: ${d.error}` : ""}`);
    for (const p of [...d.posts].sort((a, b) => (b.numbers.views ?? 0) - (a.numbers.views ?? 0)).slice(0, 30)) {
      const n = p.numbers;
      const w = watchPct(p);
      console.log(
        `${p.timestamp.slice(0, 10)}  ${String(n.views ?? "-").padStart(7)} views  ${w != null ? `${w}% watched` : n.avgWatchMs ? `${(n.avgWatchMs / 1000).toFixed(1)}s avg` : "-"}  ♥${n.likes ?? "-"} 💬${n.comments ?? "-"} ↗${n.shares ?? "-"} 🔖${n.saves ?? "-"}  ${p.video ? `[${p.video.id}]` : p.video === null ? "[not Labs]" : "[unlinked]"}  ${p.caption.split("\n")[0].slice(0, 60)}`,
      );
    }
  },

  async answers() {
    const r = await loadReview(args[0] ?? fail("usage: answers <id>"));
    for (const d of r.decisions) {
      const o = d.options.find((x) => x.id === d.answer);
      console.log(`${o ? "✓" : "…"} [${d.id}] ${d.question}\n    ${o ? `→ ${o.label} (${o.id})` : "waiting"}${d.note ? `\n    note: ${d.note}` : ""}`);
    }
    if (r.removed.length) console.log(`\nRemoved by you (don't ask again unless something changed):`);
    for (const x of r.removed) console.log(`  ✗ [${x.id}] ${x.question}`);
    const h = await loadHandoff(args[0]);
    if (h?.status === "open") console.log(`\nTimeline hand-off waiting (${h.at}): run \`lab timeline ${args[0]}\``);
    const open = r.notes.filter((n) => !n.resolved);
    if (open.length) console.log(`\nOpen notes:`);
    for (const n of open) console.log(`  [${n.id}] @${(n.atMs / 1000).toFixed(1)}s  ${n.text}`);
  },

  /**
   * Edit the timeline with the same commands as the editor (src/lab/ops.ts). One op or an array, as JSON:
   *   lab edit <id> '{"type":"clip.trim","i":0,"outMs":11200}' --label "Tighter ending"
   * The change shows up live in the user's editor and in their history (labelled Claude), and can be undone.
   */
  async edit() {
    const p = await loadProject(args[0] ?? fail("usage: edit <id> '<op json | [ops]>' [--file ops.json] [--label …] [--no-ripple]"));
    const raw = values.file ? await readFile(values.file, "utf8") : args[1] ?? fail("Give the op(s) as JSON, or --file ops.json. Ops: see src/lab/ops.ts.");
    const parsed = JSON.parse(raw) as Op | Op[];
    const ops = Array.isArray(parsed) ? parsed : [parsed];
    const env = { transcripts: await loadTranscripts(p), assets: await assetsFor((await loadLibrary()).map((a) => a.id)), analysis: await loadAnalysis(p), ripple: !values["no-ripple"] };
    const next = applyOps(p, ops, env);
    const label = values.label ?? (ops.length === 1 ? opLabel(ops[0]) : t("{n} changes", { n: ops.length }));
    await commitEdit(p, next, "claude", label);
    await log(p.id, `Claude · ${label}`, "done");
    console.log(`Applied ${ops.length} op(s): ${label}\n${JSON.stringify(describeTracks(next), null, 2)}`);
  },

  /** Every graphic by name (src/lab/moves.ts), and a quick test of one on the real video before it goes in. */
  async moves() {
    const [name] = args;
    if (!name) {
      for (const g of [...new Set(MOVES.map((m) => m.group))]) {
        console.log(`\n${g.toUpperCase()}`);
        for (const m of MOVES.filter((x) => x.group === g)) console.log(`  ${m.name.padEnd(12)} ${m.what}\n${" ".repeat(15)}Use: ${m.when}${m.needs ? `\n${" ".repeat(15)}Needs: ${m.needs}` : ""}`);
      }
      return console.log("\n`lab moves <name>` prints the edit; add `--try <id> --at <sec>` to see it on a video first.");
    }
    const m = findMove(name) ?? fail(`No move “${name}”. There are: ${MOVES.map((x) => x.name).join(", ")}`);
    const atMs = Math.round(Number(values.at ?? 0) * 1000);
    if (!Number.isFinite(atMs) || atMs < 0) fail("--at takes seconds, e.g. --at 4.2");
    // --set reaches into the item ("durationMs=3000", "props.to=12"), the same way as option-clip.
    const item = withOverrides({ atMs, ...structuredClone(m.item) } as unknown as Project, values.set ?? []) as unknown as Record<string, unknown>;
    if (!values.try) return console.log(`${m.name}: ${m.what}\nUse: ${m.when}${m.needs ? `\nNeeds: ${m.needs}` : ""}\n\nlab edit <id> '${JSON.stringify({ type: "overlay.add", kind: m.kind, item })}'`);
    if (m.needs && !values.set?.length) fail(`“${m.name}” needs ${m.needs}: pass it with --set.`);
    const p = await loadProject(values.try);
    const body = bodyDurationMs(p);
    if (atMs >= body) fail(`The video is ${sec(body)} long.`);
    const env = { transcripts: await loadTranscripts(p), assets: {}, analysis: await loadAnalysis(p) };
    const next = ProjectSchema.parse(applyOps(p, [{ type: "overlay.add", kind: m.kind, item }], env));
    const until = Math.min(body, atMs + Number(item.durationMs) + 400);
    const range: [number, number] = [Math.floor((Math.max(0, atMs - 400) / 1000) * 30), Math.max(1, Math.floor((until / 1000) * 30) - 1)];
    const out = await renderProject(next, { format: p.format, preview: true, name: `_try-${m.name}.mp4`, frameRange: range });
    console.log(`→ ${out}\n  preview: /footage/${footageRel(out)}`);
  },

  /** Clip cuts against the music (src/lab/onbeat.ts). Prints the plan; --apply moves the cuts as one undoable step. */
  async onbeat() {
    const p = await loadProject(args[0] ?? fail("usage: onbeat <id> [--apply] [--max 250]"));
    const max = Number(values.max ?? 250);
    if (!Number.isFinite(max) || max <= 0) fail("--max takes milliseconds, e.g. --max 250");
    if (!p.music?.asset) fail("This video has no music from the library: there is no beat to cut on.");
    const transcripts = await loadTranscripts(p);
    const assets = await assetsFor(referencedAssets(p));
    const analysis = await loadAnalysis(p);
    // `beatSync` is about the camera; asking for this command is asking for the cuts.
    const heard: Project = { ...p, music: { ...p.music!, beatSync: true } };
    const { offsetMs, beats } = projectBeats(heard, transcripts, assets, analysis);
    if (!beats.length) fail(`No beats known for “${p.music!.asset}”: run \`lab beats ${p.music!.asset}\` first.`);
    const cuts = beatCuts(heard, transcripts, assets, analysis, max);
    if (!cuts.length) return console.log("No cuts between clips under the music.");
    for (const c of cuts) {
      const off = `${c.offMs > 0 ? "+" : ""}${c.offMs} ms`;
      console.log(`  clip ${String(c.clip + 1).padStart(2)} → ${String(c.clip + 2).padEnd(2)} @${secs(c.atMs / 1000).padStart(7)}  ${off.padStart(8)}  ${Math.abs(c.offMs) <= ON_BEAT_MS ? "on the beat" : c.moveMs ? `move ${c.moveMs > 0 ? "+" : ""}${c.moveMs} ms` : "stays (speech, or no footage left)"}`);
    }
    const moves = cuts.filter((c) => c.moveMs);
    const on = cuts.filter((c) => Math.abs(c.offMs) <= ON_BEAT_MS).length;
    console.log(`\n${on} of ${cuts.length} cuts on the beat${moves.length ? `, ${on + moves.length} after moving ${moves.length}` : ""}.`);
    if (!moves.length) return;
    if (!values.apply) return console.log(`Move them: lab onbeat ${p.id} --apply`);
    // Clips the user arranged are locked. `cut.manual` is also set by our own `lab edit`, so only a history that is all Claude's clears it.
    const { undo } = await loadHistory(p.id);
    if (p.cut.manual && !values.force && !(undo.length && undo.every((e) => e.by === "claude"))) fail("These clips may have been arranged by hand, and that is locked. Ask the user, then run it again with --force.");
    const ops: Op[] = moves.map((c) => ({ type: "clip.trim", i: c.clip, outMs: c.outMs }));
    // The cuts were fitted to the music where it is now: keep it there, even if its drop was following the payoff.
    if (p.music!.align === "payoff") ops.push({ type: "music.set", patch: { offsetMs } });
    const next = applyOps(p, ops, { transcripts, assets, analysis });
    await ensureBase(p);
    const label = t("Cuts on the beat ({n})", { n: moves.length });
    await commitEdit(p, next, "claude", label);
    await log(p.id, `Claude · ${label}`, "done");
    console.log(`Moved ${moves.length} cut(s). Undo: lab undo ${p.id}`);
  },

  /** Undo / redo the last timeline change (the user's or Claude's). `history <id>` lists the steps. */
  async undo() {
    const r = await undoEdit(args[0] ?? fail("usage: undo <id>"));
    console.log("label" in r ? `Undid: ${r.label} (${r.by})` : "Nothing to undo.");
  },
  async redo() {
    const r = await redoEdit(args[0] ?? fail("usage: redo <id>"));
    console.log("label" in r ? `Redid: ${r.label} (${r.by})` : "Nothing to redo.");
  },
  async history() {
    const h = await loadHistory(args[0] ?? fail("usage: history <id>"));
    for (const e of h.undo) console.log(`${e.at}  ${e.by.padEnd(6)} ${e.label}`);
    console.log(`${h.undo.length} undo step(s), ${h.redo} redo.`);
  },

  /** The user's timeline hand-off: their note + what they changed. `timeline <id> done` closes it. */
  async timeline() {
    const p = await loadProject(args[0] ?? fail("usage: timeline <id> [done]"));
    if (args[1] === "done") {
      await closeHandoff(p);
      await log(p.id, t("Timeline handled ✓"), "done");
      return console.log("Hand-off closed.");
    }
    const h = await loadHandoff(p.id);
    if (!h) return console.log("No hand-off yet. Current tracks:\n" + JSON.stringify(describeTracks(p), null, 2));
    console.log(`Hand-off ${h.status} · ${h.at}\nNote: ${h.text || "(none)"}\n\nChanges since the last hand-off:\n${h.changes.join("\n") || "(none)"}`);
    console.log(`\nTracks now:\n${JSON.stringify(describeTracks(p), null, 2)}`);
  },

  async note() {
    const [id, sub, noteId] = args;
    if (sub !== "resolve" || !noteId) fail("usage: note <id> resolve <noteId>");
    await setNoteResolved(id, noteId, true);
    await log(id, `Fixed note ${noteId}`, "done");
  },

  /** What Labs remembers about this creator's taste in editing, across videos (scripts/lib/rules.ts). */
  async rules() {
    const [sub, text] = args;
    if (sub === "add") {
      const kind = values.kind as RuleKind;
      if (!text || !RULE_KINDS.includes(kind)) fail(`usage: rules add "<rule>" --kind ${RULE_KINDS.join("|")} [--from <video id>]`);
      if (values.from) await loadProject(values.from); // a rule must cite a real video
      const done = await addRule(kind, text, values.from);
      return console.log({ added: "Remembered", extended: "Already a rule: added this video to it", known: "Already a rule" }[done] + `: ${text}`);
    }
    if (sub === "picks") {
      const { picks, said } = await gatherPicks(text);
      for (const x of picks) console.log(`${x.at.slice(0, 10)} [video:${x.video}] ${x.question}\n    picked: ${x.picked}${x.over.length ? `\n    over:   ${x.over.join(" · ")}` : ""}${x.note ? `\n    wrote:  ${x.note}` : ""}`);
      if (said.length) console.log("\nNotes and hand-offs:");
      for (const x of said) console.log(`${x.at.slice(0, 10)} [video:${x.video}] ${x.text}`);
      return console.log(`\n${picks.length} pick(s), ${said.length} note(s).`);
    }
    if (sub) fail("usage: rules [picks [<id>] | add]");
    console.log((await readRules()) || "No editing rules yet. Learn them: `lab rules picks`, then `lab rules add`.");
    console.log(`→ ${RULES_FILE}`);
  },

  async list() {
    const all = await listProjects();
    if (!all.length) return console.log('No projects. Create one: npm run lab:cli -- new "Title"');
    for (const p of all) console.log(`${p.status.padEnd(10)} ${p.strategy.funnel.toUpperCase().padEnd(5)} ${p.id.padEnd(40)} ${sec(bodyDurationMs(p)).padStart(6)}  ${p.title}`);
  },
};

const run = commands[cmd ?? ""] ?? (() => fail(`Commands: ${Object.keys(commands).join(", ")}`));
run().catch((e) => fail(e instanceof Error ? e.message : String(e)));
