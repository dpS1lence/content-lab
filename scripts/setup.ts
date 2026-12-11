/**
 * npm run setup: one-time setup of the free local stack on macOS, Windows or Linux. Safe to re-run.
 *   ffmpeg, uv (runs the Python helpers), yt-dlp, transcription (mlx-whisper on Apple silicon,
 *   faster-whisper elsewhere), PySceneDetect, DeepFilterNet, face tracking (Apple Vision on a Mac,
 *   MediaPipe elsewhere), Ollama + a better local text model.
 * Install routes: Homebrew on a Mac; winget (then Chocolatey, Scoop) on Windows; apt/dnf/pacman on Linux
 * (asks for your password through sudo). Python tools go through uv on every system.
 *   --no-ollama   skip Ollama and the text model
 * What it can't install, it prints with the command to run. `npm run doctor` shows what's ready.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { APPLE_SILICON, FFMPEG_MIN, IS_MAC, IS_WIN, PLATFORM_NAME, USER_BIN, ffmpegMajor, findTool } from "../shared/platform.ts";
import { FASTER_WHISPER, TRANSCRIBER } from "../shared/transcribe.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const say = (s: string) => console.log(`\n\x1b[1;35m▸ ${s}\x1b[0m`);
const warn = (s: string) => console.log(`\x1b[33m! ${s}\x1b[0m`);
const todo: string[] = [];
const later = (what: string, how: string) => (warn(`${what}: ${how}`), todo.push(`${what}: ${how}`));

/** Run a command with its output on screen. True when it exits 0. */
const sh = (cmd: string, argv: string[], opts: { shell?: boolean } = {}) => {
  console.log(`\x1b[2m$ ${[cmd, ...argv].join(" ")}\x1b[0m`);
  const r = spawnSync(cmd, argv, { stdio: "inherit", shell: opts.shell ?? false, windowsHide: true });
  return r.status === 0;
};
const has = (name: string) => !!findTool(name);

// ── How this system installs things ─────────────────────────────────────
const root = typeof process.getuid === "function" && process.getuid() === 0;
const sudo = (cmd: string, argv: string[]) => (root || !has("sudo") ? sh(cmd, argv) : sh("sudo", [cmd, ...argv]));
type Pkg = { brew?: string; winget?: string; choco?: string; scoop?: string; apt?: string; dnf?: string; pacman?: string };
const linuxPm = IS_MAC || IS_WIN ? null : has("apt-get") ? "apt" : has("dnf") ? "dnf" : has("pacman") ? "pacman" : null;
let aptUpdated = false;

/** Install a system package with this machine's package manager. False if there's none or it failed. */
const install = (p: Pkg): boolean => {
  if (IS_MAC) return !!p.brew && has("brew") && sh("brew", ["install", p.brew]);
  if (IS_WIN) {
    if (p.winget && has("winget") && sh("winget", ["install", "--id", p.winget, "-e", "--silent", "--accept-source-agreements", "--accept-package-agreements"])) return true;
    if (p.choco && has("choco") && sh("choco", ["install", p.choco, "-y"])) return true;
    if (p.scoop && has("scoop") && sh("scoop", ["install", p.scoop], { shell: true })) return true;
    return false;
  }
  if (linuxPm === "apt" && p.apt) {
    if (!aptUpdated) aptUpdated = sudo("apt-get", ["update"]);
    return sudo("apt-get", ["install", "-y", ...p.apt.split(" ")]);
  }
  if (linuxPm === "dnf" && p.dnf) return sudo("dnf", ["install", "-y", ...p.dnf.split(" ")]);
  if (linuxPm === "pacman" && p.pacman) return sudo("pacman", ["-S", "--noconfirm", ...p.pacman.split(" ")]);
  return false;
};
const howToInstall = (p: Pkg) =>
  IS_MAC ? `brew install ${p.brew}` : IS_WIN ? `winget install --id ${p.winget} -e` : linuxPm === "dnf" ? `sudo dnf install ${p.dnf}` : linuxPm === "pacman" ? `sudo pacman -S ${p.pacman}` : `sudo apt-get install ${p.apt}`;

console.log(`Labs setup for ${PLATFORM_NAME} (${os.arch()})`);
if (IS_MAC && !has("brew")) warn("No Homebrew: ffmpeg and uv are installed with it. Get it at https://brew.sh, then re-run.");
if (IS_WIN && !has("winget") && !has("choco") && !has("scoop")) warn("No winget, Chocolatey or Scoop: install App Installer (winget) from the Microsoft Store, then re-run.");
if (!IS_MAC && !IS_WIN && !linuxPm) warn("No apt, dnf or pacman found: install ffmpeg and curl yourself.");

// ── ffmpeg ──────────────────────────────────────────────────────────────
const FFMPEG: Pkg = { brew: "ffmpeg", winget: "Gyan.FFmpeg", choco: "ffmpeg", scoop: "ffmpeg", apt: "ffmpeg", dnf: "ffmpeg", pacman: "ffmpeg" };
if (!has("ffmpeg") || !has("ffprobe")) {
  say("ffmpeg (cuts, converts and measures all video and sound)");
  if (!install(FFMPEG) || !has("ffmpeg")) later("ffmpeg", howToInstall(FFMPEG));
}

if (!IS_MAC && !IS_WIN && !has("curl")) install({ apt: "curl ca-certificates", dnf: "curl", pacman: "curl" });
fs.mkdirSync(USER_BIN, { recursive: true });

// Some distros ship an old ffmpeg (Ubuntu 22.04: 4.4). Labs needs 6+: put a current static build in ~/.local/bin,
// which Labs searches first (shared/platform.ts). The builds from johnvansickle.com are the ones ffmpeg.org links to.
const ffv = ffmpegMajor(findTool("ffmpeg") ?? "ffmpeg");
if (ffv !== null && ffv < FFMPEG_MIN) {
  if (IS_MAC || IS_WIN) later(`ffmpeg ${ffv} is too old (Labs needs ${FFMPEG_MIN}+)`, IS_MAC ? "brew upgrade ffmpeg" : "winget upgrade --id Gyan.FFmpeg -e");
  else {
    const arch = os.arch() === "arm64" ? "arm64" : os.arch() === "x64" ? "amd64" : null;
    say(`ffmpeg ${ffv} from your system is too old: adding a current build to ${USER_BIN}`);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "labs-ffmpeg-"));
    const url = `https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-${arch}-static.tar.xz`;
    const ok = !!arch && has("curl") && sh("sh", ["-c", `curl -fsSL "${url}" | tar -xJ -C "${tmp}" --strip-components=1`]);
    if (ok)
      for (const b of ["ffmpeg", "ffprobe"]) {
        fs.copyFileSync(path.join(tmp, b), path.join(USER_BIN, b));
        fs.chmodSync(path.join(USER_BIN, b), 0o755);
      }
    fs.rmSync(tmp, { recursive: true, force: true });
    if (!ok || (ffmpegMajor(path.join(USER_BIN, "ffmpeg")) ?? 0) < FFMPEG_MIN) later("ffmpeg 6+", `download ${url}, put ffmpeg and ffprobe in ${USER_BIN}`);
    else console.log(`  → ${USER_BIN}/ffmpeg (${ffmpegMajor(path.join(USER_BIN, "ffmpeg"))}.x)`);
  }
}

// ── Linux: the libraries Remotion's headless Chrome renders with (macOS and Windows have them) ──
if (!IS_MAC && !IS_WIN && linuxPm) {
  say("Libraries for rendering videos (Remotion's headless Chrome) and face tracking (OpenCV)");
  // Ubuntu 24.04 renamed libasound2 to libasound2t64.
  const alsa = linuxPm === "apt" && spawnSync("apt-cache", ["show", "libasound2t64"], { stdio: "ignore" }).status === 0 ? "libasound2t64" : "libasound2";
  const libs: Pkg = {
    apt: `libnss3 libdbus-1-3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libgbm1 ${alsa} libxrandr2 libxkbcommon0 libxfixes3 libxcomposite1 libxdamage1 libpango-1.0-0 libcairo2 libgl1 libgles2 libegl1 libglib2.0-0 libxcb1`,
    dnf: "nss dbus-libs atk at-spi2-atk cups-libs mesa-libgbm alsa-lib libXrandr libxkbcommon libXfixes libXcomposite libXdamage pango cairo mesa-libGL mesa-libGLES mesa-libEGL glib2 libxcb",
    pacman: "nss dbus atk at-spi2-core libcups mesa alsa-lib libxrandr libxkbcommon libxfixes libxcomposite libxdamage pango cairo libglvnd glib2 libxcb",
  };
  if (!install(libs)) later("Rendering libraries", howToInstall(libs));
}

// ── uv: runs every Python helper with its own Python (no system Python needed) ──
if (!has("uv")) {
  say("uv (installs and runs the Python helpers)");
  const ok = IS_MAC
    ? install({ brew: "uv" })
    : IS_WIN
      ? install({ winget: "astral-sh.uv", choco: "uv", scoop: "uv" }) ||
        sh("powershell", ["-ExecutionPolicy", "ByPass", "-NoProfile", "-Command", "irm https://astral.sh/uv/install.ps1 | iex"])
      : has("curl") && sh("sh", ["-c", "curl -LsSf https://astral.sh/uv/install.sh | sh"]);
  if (!ok || !has("uv")) later("uv", IS_MAC ? "brew install uv" : IS_WIN ? "winget install --id astral-sh.uv -e" : "curl -LsSf https://astral.sh/uv/install.sh | sh");
}
const UV = findTool("uv");
const uv = (argv: string[]) => !!UV && sh(UV, argv);
fs.mkdirSync(USER_BIN, { recursive: true });

if (UV) {
  say("yt-dlp (downloads TikTok / Instagram / YouTube videos for analysis)");
  uv(["tool", "install", "--upgrade", "yt-dlp"]) || later("yt-dlp", "uv tool install yt-dlp");

  if (TRANSCRIBER === "mlx") {
    if (!has("mlx_whisper")) {
      say("mlx-whisper (transcribes and captions, runs on the Mac's GPU)");
      uv(["tool", "install", "mlx-whisper"]) || later("mlx-whisper", "uv tool install mlx-whisper");
    }
  } else {
    say(`faster-whisper (transcribes and captions${IS_MAC ? "" : "; an NVIDIA GPU is used when CUDA works, else the CPU, which is slower"})`);
    // uv caches the environment, so the first video doesn't wait for the download. The model (~1.6 GB) comes on the first transcription.
    uv(["run", "--quiet", "--python", "3.12", "--with", FASTER_WHISPER, "python", "-c", "import faster_whisper; print('faster-whisper', faster_whisper.__version__)"]) ||
      later("faster-whisper", `uv run --python 3.12 --with "${FASTER_WHISPER}" python -c "import faster_whisper"`);
  }

  if (!has("scenedetect")) {
    say("PySceneDetect (finds the shots in imported footage)");
    uv(["tool", "install", "scenedetect", "--with", "opencv-python-headless"]) || later("PySceneDetect", "uv tool install scenedetect --with opencv-python-headless");
  }

  if (!IS_MAC) {
    say("Face tracking and cut-outs (MediaPipe and rembg; on a Mac this is Apple Vision)");
    uv(["run", "--quiet", "--python", "3.12", "--with", "mediapipe>=0.10.14,<0.11", "python", "-c", "import mediapipe; from mediapipe.tasks.python import vision; print('mediapipe', mediapipe.__version__)"]) ||
      later("MediaPipe (face tracking)", "check your internet connection and re-run npm run setup");
    uv(["run", "--quiet", "--python", "3.12", "--with", "rembg[cpu]>=2.0.60,<3", "--with", "pillow", "python", "-c", "from rembg import remove, new_session; print('rembg ready')"]) ||
      later("rembg (element cut-outs)", "check your internet connection and re-run npm run setup");
  }
}

// ── DeepFilterNet: AI noise removal, a single program from its GitHub release ──
const DF_VERSION = "0.5.6";
const dfName = IS_WIN ? "deep-filter.exe" : "deep-filter";
if (!has("deep-filter")) {
  const target = (
    {
      "darwin-arm64": "aarch64-apple-darwin",
      "darwin-x64": "x86_64-apple-darwin",
      "linux-x64": "x86_64-unknown-linux-musl",
      "linux-arm64": "aarch64-unknown-linux-gnu",
      "win32-x64": "x86_64-pc-windows-msvc.exe",
    } as Record<string, string>
  )[`${IS_MAC ? "darwin" : IS_WIN ? "win32" : "linux"}-${os.arch()}`];
  if (target) {
    say(`DeepFilterNet ${DF_VERSION} (AI noise removal for phone audio)`);
    const url = `https://github.com/Rikorose/DeepFilterNet/releases/download/v${DF_VERSION}/deep-filter-${DF_VERSION}-${target}`;
    const out = path.join(USER_BIN, dfName);
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
      fs.chmodSync(out, 0o755);
      if (IS_MAC) spawnSync("xattr", ["-d", "com.apple.quarantine", out], { stdio: "ignore" });
      console.log(`  → ${out}`);
    } catch (e) {
      later("DeepFilterNet", `download ${url} to ${out} (${(e as Error).message})`);
    }
  } else console.log("DeepFilterNet: no build for this machine; voices are cleaned with ffmpeg only.");
}

if (IS_MAC && spawnSync("xcode-select", ["-p"], { stdio: "ignore" }).status !== 0)
  console.log("Face tracking with Apple Vision needs Xcode's command line tools: run  xcode-select --install  (without them, the MediaPipe version is used).");

// ── Ollama: the free local text model ───────────────────────────────────
if (!args.includes("--no-ollama")) {
  if (!has("ollama")) {
    say("Ollama (free local text model for ideas and breakdowns)");
    const ok = IS_MAC
      ? false // the Mac app (with its menu-bar server) comes from ollama.com
      : IS_WIN
        ? install({ winget: "Ollama.Ollama", choco: "ollama", scoop: "ollama" })
        : has("curl") && sh("sh", ["-c", "curl -fsSL https://ollama.com/install.sh | sh"]);
    if (!ok || !has("ollama")) later("Ollama", IS_WIN ? "winget install --id Ollama.Ollama -e (or https://ollama.com/download)" : IS_MAC ? "install it from https://ollama.com (free), then re-run" : "curl -fsSL https://ollama.com/install.sh | sh");
  }
  const ollama = findTool("ollama");
  if (ollama) {
    const model = process.env.OLLAMA_MODEL ?? "gemma4:12b";
    say(`Local text model: ${model} (better ideas than the small default; ~7 GB once)`);
    if (!sh(ollama, ["pull", model])) later(`Ollama model ${model}`, `start Ollama (the app, or: ollama serve), then: ollama pull ${model}`);
  }
}

const env = path.join(ROOT, ".env");
if (!fs.existsSync(env)) fs.copyFileSync(path.join(ROOT, ".env.example"), env);

if (!IS_MAC || !APPLE_SILICON) console.log(`\nOn ${PLATFORM_NAME} transcription and face tracking run on the CPU (or an NVIDIA GPU for transcription): expect them to take several times longer than on a Mac with Apple silicon.`);
if (todo.length) {
  console.log("\n\x1b[1mStill to do by hand:\x1b[0m");
  for (const x of todo) console.log(`  • ${x}`);
}
if (IS_WIN) console.log("\nOpen a new terminal so it sees the newly installed programs.");
say("Done. Check what's ready with: npm run doctor   ·   start with: npm run labs  →  http://localhost:4500");
