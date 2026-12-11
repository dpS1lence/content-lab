/**
 * npm run labs: start all of Labs with one command.
 *   planning  →  http://localhost:4500   ← open this one
 *   editing (editor/) → http://localhost:4400   (shown inside Labs in its Videos tab)
 * Ctrl+C stops both. If the editor is already running, it is left alone.
 */
import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { REPO, VIDEO_LAB } from "../src/store.ts";
import { VIDEO_LAB_PORT, videoLabEnv, videoLabUp } from "../src/videolab.ts";
import { t } from "../shared/i18n.ts";
import { killTree, spawnNpm } from "../shared/platform.ts";

const kids: ChildProcess[] = [];
const run = (name: string, cwd: string, color: number, env: NodeJS.ProcessEnv = { ...process.env, FORCE_COLOR: "1" }) => {
  const p = spawnNpm(["run", "lab"], { cwd, stdio: ["ignore", "pipe", "pipe"], env, windowsHide: true });
  const tag = `\x1b[${color}m${name.padEnd(8)}\x1b[0m│ `;
  const out = (s: NodeJS.WritableStream) => (b: Buffer) => s.write(b.toString().replace(/^(?=.)/gm, tag));
  p.stdout!.on("data", out(process.stdout));
  p.stderr!.on("data", out(process.stderr));
  p.on("exit", (code) => console.log(`${tag}${t("stopped ({code})", { code: code ?? t("signal") })}`));
  kids.push(p);
};

const stop = () => {
  for (const k of kids) killTree(k, "SIGINT");
  setTimeout(() => process.exit(0), 500);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

if (!fs.existsSync(path.join(VIDEO_LAB, "package.json"))) console.log(t("(No Video Lab in {dir}: starting the Ideas half only)", { dir: VIDEO_LAB }));
else if (await videoLabUp()) console.log(t("editor   │ already running on :{port}", { port: VIDEO_LAB_PORT }));
else run(t("editor"), VIDEO_LAB, 35, videoLabEnv({ FORCE_COLOR: "1" }));
run(t("ideas"), REPO, 36);
console.log(`\n  labs → http://localhost:${process.env.PORT ?? 4500}\n`);
