/**
 * npm run check:private: fails if anything git would commit looks private.
 *   - the active workspace's brand name / URL (unless it's the example workspace)
 *   - your home folder path, user name, git e-mail
 *   - API keys and tokens
 *   - media files (footage, renders, sketches) and anything over 2 MB
 * Add extra words (customer names, places) to .private-words in the repo root (one per line, gitignored).
 * Run it before every commit; it scans tracked files plus new files git doesn't ignore.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { config, EXAMPLE, WS } from "../shared/workspace.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const git = (...args: string[]) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();

const files = git("ls-files", "--cached", "--others", "--exclude-standard").split("\n").filter(Boolean);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type Rule = { name: string; re: RegExp };
const rules: Rule[] = [
  { name: "home folder path", re: new RegExp(escape(os.homedir())) },
  { name: "user name in a path", re: new RegExp(`/Users/${escape(os.userInfo().username)}\\b|/home/${escape(os.userInfo().username)}\\b`) },
  { name: "API key or token", re: /\b(sk-ant-[\w-]{20,}|sk-[A-Za-z0-9]{32,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{30,}|github_pat_\w{20,}|xox[bp]-[\w-]{10,}|AIza[\w-]{30,})\b/ },
  { name: "key assigned in a file", re: /^\s*(ANTHROPIC_API_KEY|FAL_KEY|PIXABAY_API_KEY|FREESOUND_API_KEY|FREESOUND_CLIENT_ID|GEMINI_API_KEY)\s*=\s*\S{8,}/m },
];
try {
  const email = git("config", "user.email");
  if (email) rules.push({ name: "your git e-mail", re: new RegExp(escape(email), "i") });
} catch {
  /* no git e-mail set */
}
if (path.resolve(WS) !== path.resolve(EXAMPLE) && !fs.existsSync(path.join(WS, ".example"))) {
  const { name, url } = config.brand;
  if (name && name !== "Brand") rules.push({ name: `brand name “${name}” (active workspace)`, re: new RegExp(`\\b${escape(name)}\\b`) });
  if (url && url !== "example.com") rules.push({ name: `brand URL “${url}” (active workspace)`, re: new RegExp(escape(url), "i") });
}
const extra = path.join(ROOT, ".private-words");
if (fs.existsSync(extra))
  for (const w of fs.readFileSync(extra, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")))
    rules.push({ name: `private word “${w}”`, re: new RegExp(escape(w), "i") });

const MEDIA = /\.(mp4|mov|m4v|webm|mkv|wav|mp3|m4a|aac|flac)$/i;
const ALLOWED_MEDIA = [/^examples\/workspace\/brand\/assets\//, /^editor\/public\/(kit|samples)\//, /^public\/brand\//, /^editor\/dashboard\//];
const SKIP_TEXT = [/^package-lock\.json$/, /^scripts\/check-private\.ts$/];

const problems: string[] = [];
for (const f of files) {
  const abs = path.join(ROOT, f);
  if (!fs.existsSync(abs) || fs.lstatSync(abs).isSymbolicLink()) continue;
  const size = fs.statSync(abs).size;
  if (MEDIA.test(f)) problems.push(`${f}: media file (footage and renders belong in the workspace's footage folder)`);
  else if (size > 2 * 1024 * 1024 && !ALLOWED_MEDIA.some((r) => r.test(f))) problems.push(`${f}: ${(size / 1048576).toFixed(1)} MB (too big for the repo)`);
  if (size > 1024 * 1024 || SKIP_TEXT.some((r) => r.test(f))) continue;
  const text = fs.readFileSync(abs);
  if (text.includes(0)) continue; // binary
  const lines = text.toString("utf8").split("\n");
  for (const rule of rules)
    lines.forEach((line, i) => {
      if (rule.re.test(line)) problems.push(`${f}:${i + 1}: ${rule.name}: ${line.trim().slice(0, 120)}`);
    });
}

if (problems.length) {
  console.error(`✗ ${problems.length} thing(s) look private:\n\n${problems.map((p) => `  ${p}`).join("\n")}\n`);
  console.error("Move brand data to the workspace, or add the file to .gitignore. Words that are fine can be rephrased.");
  process.exit(1);
}
console.log(`✓ ${files.length} files checked: nothing private found.`);
