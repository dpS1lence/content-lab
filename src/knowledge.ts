/** What every prompt knows: the brand file and the playbook from the Video Lab. */
import fs from "node:fs";
import path from "node:path";
import { BRAND, VIDEO_LAB, readText } from "./store.ts";

/** The brand file. With `max`, cut at the last line break before it (never mid-sentence), and say so. */
export const brandContext = async (max?: number) => {
  const md = await readText(path.join(BRAND, "context.md"));
  if (!max || md.length <= max) return md;
  return `${md.slice(0, md.lastIndexOf("\n", max))}\n(…the brand file goes on)`;
};

/** The Video Lab's playbook (algorithm + funnel strategy), trimmed to the parts that shape ideas. */
export const playbook = async () => {
  // The workspace's own playbook wins; the editor ships a neutral default.
  const f = [path.join(BRAND, "PLAYBOOK.md"), path.join(VIDEO_LAB, "brand/PLAYBOOK.md")].find((x) => fs.existsSync(x));
  if (!f) return "";
  const md = await readText(f);
  const keep = ["## What the algorithms reward", "## Content strategy", "## Hook formulas", "## Structure of a"];
  return md
    .split(/\n(?=## )/)
    .filter((sec) => keep.some((k) => sec.startsWith(k)))
    .join("\n")
    .slice(0, 6000);
};
