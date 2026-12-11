/**
 * Everything that differs between macOS, Windows and Linux, in one place.
 *  - PLATFORM / APPLE_SILICON: which fast paths apply (mlx-whisper and Apple Vision only on a Mac).
 *    `LAB_PLATFORM=linux|win32|darwin` pretends to be another system, to exercise its code paths.
 *  - findTool(): a command on PATH or where installers put it (~/.local/bin for uv tools, Homebrew),
 *    with Windows' .exe/.cmd extensions.
 *  - spawnNpm() / killTree(): npm is npm.cmd on Windows, and killing it must take its children along.
 *  - linkDir(): a folder link that needs no admin rights on Windows (a junction).
 *  - toRel(): paths stored in project/library JSON always use "/", so they work in URLs and on every system.
 */
import { spawn, spawnSync, type ChildProcess, type SpawnOptions } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type Platform = "darwin" | "win32" | "linux";
const forced = process.env.LAB_PLATFORM as Platform | undefined;
export const PLATFORM: Platform = forced === "darwin" || forced === "win32" || forced === "linux" ? forced : process.platform === "win32" ? "win32" : process.platform === "darwin" ? "darwin" : "linux";
export const IS_WIN = PLATFORM === "win32";
export const IS_MAC = PLATFORM === "darwin";
/** The real OS (process spawning, file links): LAB_PLATFORM never changes how commands are launched. */
const REAL_WIN = process.platform === "win32";
export const APPLE_SILICON = IS_MAC && process.arch === "arm64";
export const PLATFORM_NAME = IS_MAC ? (APPLE_SILICON ? "macOS (Apple silicon)" : "macOS (Intel)") : IS_WIN ? "Windows" : "Linux";

/** Where `uv tool install` and `npm run setup` put command-line tools (the same folder on all three systems). */
export const USER_BIN = path.join(os.homedir(), ".local", "bin");

/** Folders installers put tools in that a fresh terminal's PATH may not have yet (searched after PATH). */
const EXTRA_DIRS = REAL_WIN
  ? [
      path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "Microsoft", "WinGet", "Links"),
      path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "Programs", "Ollama"),
      path.join(os.homedir(), "scoop", "shims"),
      "C:\\ProgramData\\chocolatey\\bin",
    ]
  : ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/snap/bin"];

// Children (ffmpeg, uv, yt-dlp…) are started by name: make sure they're found even if this terminal's PATH
// predates the install. ~/.local/bin goes first when it's missing (setup puts a current ffmpeg there on Linux
// distros whose own is too old); the rest is appended, so whatever PATH already had keeps priority.
{
  const key = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
  const have = (process.env[key] ?? "").split(path.delimiter).filter(Boolean);
  const first = !have.includes(USER_BIN) && fs.existsSync(USER_BIN) ? [USER_BIN] : [];
  const add = EXTRA_DIRS.filter((d) => !have.includes(d) && fs.existsSync(d));
  if (first.length || add.length) process.env[key] = [...first, ...have, ...add].join(path.delimiter);
}

/** Labs needs ffmpeg 6 or newer (older ffprobe can't read the rotation of phone videos). */
export const FFMPEG_MIN = 6;
/** Major version of the ffmpeg that runs by name (null if none; Infinity for builds from git, which are newest). */
export const ffmpegMajor = (cmd = "ffmpeg"): number | null => {
  const r = spawnSync(cmd, ["-version"], { encoding: "utf8", windowsHide: true });
  if (r.status !== 0 || !r.stdout) return null;
  const m = r.stdout.match(/ffmpeg version n?(\d+)\./);
  return m ? Number(m[1]) : Infinity;
};

const EXTS = REAL_WIN ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean).map((e) => e.toLowerCase()) : [""];
const isFile = (p: string) => {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
};

/** Absolute path of a command, or null. Looks in ~/.local/bin first, then PATH, then the usual install folders. */
export const findTool = (name: string): string | null => {
  const pathVar = Object.entries(process.env).find(([k]) => k.toUpperCase() === "PATH")?.[1] ?? "";
  const dirs = [USER_BIN, ...pathVar.split(path.delimiter).filter(Boolean), ...EXTRA_DIRS];
  for (const d of dirs)
    for (const e of EXTS) {
      const p = path.join(d, name + e);
      if (isFile(p)) return p;
    }
  return null;
};
/** The command to run: its full path when found (so it works even if PATH misses ~/.local/bin), else the bare name. */
export const tool = (name: string) => findTool(name) ?? name;

/**
 * Run npm with arguments, on every system. Under `npm run`, npm_execpath is npm's own script: run it with
 * this Node, no shell needed. Otherwise npm (npm.cmd on Windows, which only starts through a shell).
 */
export const spawnNpm = (args: string[], opts: SpawnOptions = {}): ChildProcess => {
  const cli = process.env.npm_execpath;
  if (cli && /\.(c?js|mjs)$/.test(cli) && fs.existsSync(cli)) return spawn(process.execPath, [cli, ...args], opts);
  return REAL_WIN ? spawn("npm.cmd", args, { ...opts, shell: true }) : spawn("npm", args, opts);
};

/** Stop a process and everything it started (on Windows a plain kill leaves the children running). */
export const killTree = (p: ChildProcess, signal: NodeJS.Signals = "SIGINT") => {
  if (!p.pid || p.exitCode !== null) return;
  if (REAL_WIN) spawnSync("taskkill", ["/pid", String(p.pid), "/T", "/F"], { stdio: "ignore" });
  else p.kill(signal);
};

/** Make `at` a link to the folder `target`. A junction on Windows (symlinks there need Developer Mode or admin). */
export const linkDir = (target: string, at: string) => fs.symlinkSync(target, at, REAL_WIN ? "junction" : "dir");
/** Does the link at `at` point to `target`? (Windows reports junction targets with a \\?\ prefix and a trailing \.) */
export const linksTo = (at: string, target: string) => {
  const clean = (p: string) => path.resolve(p.replace(/^\\\\\?\\/, "")).replace(/[\\/]+$/, "").toLowerCase();
  const got = fs.readlinkSync(at);
  return REAL_WIN ? clean(got) === clean(target) : got === target;
};

/** A path relative to `root`, with "/" separators: how files are stored in JSON and used in URLs. */
export const toRel = (root: string, abs: string) => path.relative(root, abs).split(path.sep).join("/");

/**
 * How to run a command installed with `npm i -g` (or any tool): [executable, leading args].
 * On Windows npm installs a .cmd shim, which Node can only start through a shell (and cmd.exe mangles
 * arguments with quotes or spaces), so run the script the shim points to with this Node instead.
 */
export const commandFor = (name: string): [string, string[]] => {
  const found = findTool(name);
  if (found && REAL_WIN && /\.(cmd|bat)$/i.test(found)) {
    const m = fs.readFileSync(found, "utf8").match(/"%~?dp0%?\\([^"]+?\.(?:c?js|mjs|exe))"/i);
    const target = m && path.join(path.dirname(found), m[1]);
    if (target && fs.existsSync(target)) return /\.exe$/i.test(target) ? [target, []] : [process.execPath, [target]];
  }
  return [found ?? name, []];
};
