/**
 * npm run workspace -- <command>
 *
 *   (no command) | show        which workspace is active and where its data lives
 *   link                       connect the code to it (runs on install and on every start)
 *   new <folder> [--name N]    create a workspace from examples/workspace
 *   use <folder>               make it the active one (writes LAB_WORKSPACE to .env)
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const [cmd = "show", arg] = process.argv.slice(2);
const flag = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const ROOT = path.resolve(import.meta.dirname, "..");
const abs = (p: string) => path.resolve(p.replace(/^~(?=$|[/\\])/, os.homedir()));

const setEnv = (key: string, value: string) => {
  const f = path.join(ROOT, ".env");
  const lines = fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter((l) => !l.startsWith(`${key}=`)) : [];
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  fs.writeFileSync(f, [...lines, `${key}=${value}`, ""].join("\n"));
};

if (cmd === "new") {
  if (!arg) throw new Error("usage: npm run workspace -- new <folder> [--name N]");
  const dir = abs(arg);
  if (fs.existsSync(dir)) throw new Error(`${dir} already exists`);
  fs.cpSync(path.join(ROOT, "examples", "workspace"), dir, { recursive: true });
  const name = flag("name");
  if (name) {
    const f = path.join(dir, "workspace.json");
    const w = JSON.parse(fs.readFileSync(f, "utf8"));
    w.name = name;
    w.brand.name = name;
    fs.writeFileSync(f, JSON.stringify(w, null, 2) + "\n");
  }
  console.log(`Created ${dir}\nEdit workspace.json and brand/context.md, then: npm run workspace -- use ${arg}`);
} else if (cmd === "use") {
  if (!arg) throw new Error("usage: npm run workspace -- use <folder>");
  const dir = abs(arg);
  if (!fs.existsSync(path.join(dir, "workspace.json"))) throw new Error(`${dir} has no workspace.json`);
  setEnv("LAB_WORKSPACE", dir.startsWith(os.homedir()) ? dir.replace(os.homedir(), "~") : dir);
  process.env.LAB_WORKSPACE = dir;
  const ws = await import("../shared/workspace.ts");
  ws.linkWorkspace();
  console.log(`Active workspace: ${ws.WS}. Restart Labs (npm run labs) to switch.`);
} else {
  const ws = await import("../shared/workspace.ts");
  ws.linkWorkspace();
  if (cmd !== "link")
    console.log(
      [
        `Workspace: ${ws.config.name}  (${ws.WS})`,
        `Language:  ${ws.LANG}`,
        `Brand:     ${ws.config.brand.name} · ${ws.config.brand.url}`,
        `Footage:   ${ws.FOOTAGE_ROOT}`,
      ].join("\n"),
    );
}
