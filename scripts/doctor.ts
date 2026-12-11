/**
 * npm run doctor: what's ready on this machine and in the active workspace, and how to fix what isn't.
 *   ✓ ready   ! optional: a feature is off until you fix it   ✗ needed: a core job fails without it
 * Exit code 1 when something needed is missing. Reads only; installs nothing (that's npm run setup).
 * Don't import src/ or editor/scripts/ here: their stores link the workspace on load, and doctor must not write.
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { t } from "../shared/i18n.ts";
import { APPLE_SILICON, FFMPEG_MIN, IS_MAC, IS_WIN, PLATFORM_NAME, commandFor, ffmpegMajor, findTool } from "../shared/platform.ts";
import { TRANSCRIBER, WHISPER_MODEL } from "../shared/transcribe.ts";
import { EXAMPLE, FOOTAGE_ROOT, LANG, WS, config } from "../shared/workspace.ts";

const run = promisify(execFile);

/** A tool on PATH, in ~/.local/bin (where uv and setup put them) or where this system's installers do. */
const tool = async (name: string): Promise<string | null> => findTool(name);
/** How to install a system tool here. */
const sys = (o: { mac: string; win: string; linux: string }) => (IS_MAC ? o.mac : IS_WIN ? o.win : o.linux);
/** The command exits 0 (its output is thrown away: some print tokens). */
const succeeds = async (cmd: string, args: string[]) => run(cmd, args, { timeout: 15_000 }).then(
  () => true,
  () => false,
);

type Level = "ok" | "optional" | "needed";
const rows: { section: string; level: Level; what: string; fix?: string }[] = [];
let section = "";
const add = (level: Level, what: string, fix?: string) => rows.push({ section, level, what, fix });
const check = (ok: boolean, level: Exclude<Level, "ok">, what: string, fix: string) => add(ok ? "ok" : level, what, ok ? undefined : fix);

// ── Tools ───────────────────────────────────────────────────────────────
section = t("Tools");
add("ok", t("System: {s}", { s: `${PLATFORM_NAME}, ${os.arch()}` }));
const node = Number(process.versions.node.split(".")[0]);
check(node >= 22, "needed", t("Node {v}", { v: process.versions.node }), t("Install Node 22 or newer"));
const ffv = (await tool("ffprobe")) ? ffmpegMajor() : null;
if (ffv !== null && ffv < FFMPEG_MIN) add("needed", t("ffmpeg {v} is too old (Labs needs {min} or newer)", { v: ffv, min: FFMPEG_MIN }), sys({ mac: "brew upgrade ffmpeg", win: "winget upgrade --id Gyan.FFmpeg -e", linux: "npm run setup (puts a current ffmpeg in ~/.local/bin)" }));
else check(ffv !== null, "needed", "ffmpeg", sys({ mac: "brew install ffmpeg", win: "winget install --id Gyan.FFmpeg -e", linux: "sudo apt-get install ffmpeg" }));
const hasUv = !!(await tool("uv"));
check(hasUv, "needed", t("uv (installs and runs the Python helpers)"), sys({ mac: "brew install uv", win: "winget install --id astral-sh.uv -e", linux: "curl -LsSf https://astral.sh/uv/install.sh | sh" }));
if (TRANSCRIBER === "mlx") check(!!(await tool("mlx_whisper")), "needed", t("mlx-whisper (transcription and captions)"), "npm run setup");
else {
  // faster-whisper runs through uv (editor/scripts/transcribe.py): ready when uv is.
  check(hasUv, "needed", t("faster-whisper (transcription and captions, through uv)"), "npm run setup");
  add("ok", APPLE_SILICON ? t("Transcription forced to faster-whisper (LAB_TRANSCRIBER)") : t("Transcription runs on the CPU (or an NVIDIA GPU with CUDA): slower than a Mac with Apple silicon"));
}
// mlx-community/x → models--mlx-community--x; faster-whisper's "large-v3-turbo" → models--mobiuslabsgmbh--faster-whisper-large-v3-turbo
const repo = WHISPER_MODEL.includes("/") ? WHISPER_MODEL : WHISPER_MODEL === "large-v3-turbo" || WHISPER_MODEL === "turbo" ? "mobiuslabsgmbh/faster-whisper-large-v3-turbo" : `Systran/faster-whisper-${WHISPER_MODEL}`;
const hfCache = path.join(process.env.HF_HOME ?? path.join(os.homedir(), ".cache", "huggingface"), "hub", `models--${repo.replace("/", "--")}`);
if (fs.existsSync(hfCache)) add("ok", t("Whisper model {m}", { m: WHISPER_MODEL }));
else add("ok", t("Whisper model {m}: downloads on the first transcription (~1.6 GB)", { m: WHISPER_MODEL }));
check(!!(await tool("yt-dlp")), "optional", t("yt-dlp (downloads links saved as inspiration)"), "npm run setup");
check(!!(await tool("scenedetect")), "optional", t("PySceneDetect (finds the shots in imported footage)"), "npm run setup");
check(!!(await tool("deep-filter")), "optional", t("DeepFilterNet (AI noise removal; without it ffmpeg cleans the voice)"), "npm run setup");
if (IS_MAC) check(await succeeds("xcrun", ["--find", "swiftc"]), "optional", t("Swift (face tracking with Apple Vision)"), "xcode-select --install");
else check(hasUv, "optional", t("Face tracking and cut-outs (MediaPipe and rembg, through uv)"), "npm run setup");

// ── Engines ─────────────────────────────────────────────────────────────
section = t("Engines");
// Same rule as src/llm.ts: auto = Ollama if it's running with a model, else Claude if a key is set.
const ollama: string[] = await fetch(`${process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434"}/api/tags`, { signal: AbortSignal.timeout(3000) })
  .then((r) => r.json() as Promise<{ models: { name: string }[] }>)
  .then((j) => j.models.map((m) => m.name).filter((n) => !/embed/.test(n)))
  .catch(() => []);
const want = process.env.LLM_PROVIDER ?? "auto";
const claude = !!process.env.ANTHROPIC_API_KEY;
if ((want === "claude" || (want === "auto" && !ollama.length)) && claude) add("ok", t("Text model: {p} {m}", { p: "Claude API", m: "" }).trim());
else if (want !== "claude" && ollama.length) add("ok", t("Text model: {p} {m}", { p: "Ollama", m: ollama.slice(0, 3).join(", ") + (ollama.length > 3 ? ", …" : "") }));
else
  add(
    "needed",
    t("Text model"),
    want === "claude" ? t("Add ANTHROPIC_API_KEY to .env") : (await tool("ollama")) ? t("Start Ollama and pull a model: ollama pull gemma4:12b") : t("Install Ollama ({how}), then: ollama pull gemma4:12b", { how: sys({ mac: "https://ollama.com", win: "winget install --id Ollama.Ollama -e", linux: "curl -fsSL https://ollama.com/install.sh | sh" }) }),
  );
add("ok", t("Sketches: Pollinations (free, online) or built-in stick figures"));
const hf = (await tool("higgsfield")) && commandFor("higgsfield");
if (!hf) add("optional", t("Higgsfield CLI (3D elements beside the speaker; uses your credits)"), "npm i -g @higgsfield/cli && higgsfield auth login");
else check(await succeeds(hf[0], [...hf[1], "auth", "token"]), "optional", t("Higgsfield CLI, logged in"), "higgsfield auth login");

// ── Workspace ───────────────────────────────────────────────────────────
section = t("Workspace");
add("ok", t("{name} ({lang}) at {path}", { name: config.brand.name, lang: LANG, path: WS }));
const example = JSON.parse(fs.readFileSync(path.join(EXAMPLE, "workspace.json"), "utf8")) as { brand: { name: string } };
check(config.brand.name !== example.brand.name, "optional", t("Your own brand"), t("Still the example brand: edit {files}, or npm run workspace -- new ~/my-brand", { files: "workspace.json, brand/context.md, brand/theme.json" }));
check(fs.existsSync(FOOTAGE_ROOT), "optional", t("Footage folder {path}", { path: FOOTAGE_ROOT }), t("Created on the first import"));
check(!!process.env.PIXABAY_API_KEY, "optional", t("PIXABAY_API_KEY (stock video, images, music)"), t("Free key at {url}, then add it to {file}", { url: "pixabay.com/api/docs", file: path.join(WS, ".env") }));
check(!!process.env.FREESOUND_API_KEY, "optional", t("FREESOUND_API_KEY (sound effects)"), t("Free key at {url}, then add it to {file}", { url: "freesound.org/apiv2/apply", file: path.join(WS, ".env") }));
check(!!process.env.GEMINI_API_KEY, "optional", t("GEMINI_API_KEY (watches footage, reviews cuts)"), t("Free key at {url}, then add it to {file}", { url: "aistudio.google.com/apikey", file: path.join(WS, ".env") }));
check(!!process.env.INSTAGRAM_TOKEN, "optional", t("INSTAGRAM_TOKEN (Results: your posts' numbers)"), t("Connect on the Results page (Videos tab → Results); it walks you through getting the token"));

// ── Library ─────────────────────────────────────────────────────────────
section = t("Library");
let assets: { type: string; id: string }[] = [];
try {
  assets = JSON.parse(fs.readFileSync(path.join(FOOTAGE_ROOT, "_library", "library.json"), "utf8"));
} catch {
  /* no library yet */
}
const count = (type: string) => assets.filter((a) => a.type === type).length;
if (!assets.length) add("optional", t("The asset library is empty (music, sound effects, B-roll, stickers)"), t("npm run edit -- kit (sound effects, needs FREESOUND_API_KEY) · npm run edit -- asset search … · or drop your own files into a video"));
else add("ok", t("{n} assets: {music} music · {sfx} sound effects · {video} videos · {stickers} stickers", { n: assets.length, music: count("music"), sfx: count("sfx"), video: count("video"), stickers: count("sticker") + count("image") }));

// ── Report ──────────────────────────────────────────────────────────────
const mark = { ok: "\x1b[32m✓\x1b[0m", optional: "\x1b[33m!\x1b[0m", needed: "\x1b[31m✗\x1b[0m" };
let last = "";
for (const r of rows) {
  if (r.section !== last) console.log(`\n\x1b[1m${(last = r.section)}\x1b[0m`);
  console.log(`  ${mark[r.level]} ${r.what}`);
  if (r.fix) console.log(`      \x1b[2m→ ${r.fix}\x1b[0m`);
}
const needed = rows.filter((r) => r.level === "needed").length;
const optional = rows.filter((r) => r.level === "optional").length;
console.log(
  `\n${needed ? t("{n} needed thing(s) missing: fix those first.", { n: needed }) : t("Ready to make videos.")}${optional ? " " + t("{n} optional thing(s) off.", { n: optional }) : ""}\n`,
);
process.exit(needed ? 1 : 0);
