/**
 * The Video Lab (editor/) is the editing half of Labs. It runs as its own server (port 4400);
 * Labs shows it in its Videos tab and can start it on demand.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { VIDEO_LAB } from "./store.ts";
import { t } from "../shared/i18n.ts";
import { spawnNpm } from "../shared/platform.ts";

export const VIDEO_LAB_URL = process.env.VIDEO_LAB_URL ?? "http://localhost:4400";
export const VIDEO_LAB_LOG = path.join(os.tmpdir(), "labs-video-lab.log");
/** The editor's own port. Labs may run with PORT=4500 in its env; the editor must not inherit it. */
export const VIDEO_LAB_PORT = new URL(VIDEO_LAB_URL).port || "4400";
export const videoLabEnv = (extra: Record<string, string> = {}) => ({ ...process.env, ...extra, PORT: VIDEO_LAB_PORT });

export const videoLabUp = async () => {
  try {
    const r = await fetch(`${VIDEO_LAB_URL}/api/projects`, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
};

/** Is the editor up, and how many of Claude's questions wait for the user (the Videos tab's badge)? */
export const videoLabStatus = async () => {
  let ok = false;
  let waiting = 0;
  try {
    const r = await fetch(`${VIDEO_LAB_URL}/api/projects`, { signal: AbortSignal.timeout(1500) });
    ok = r.ok;
    if (ok) waiting = ((await r.json()) as { waiting?: number }[]).reduce((n, p) => n + (p.waiting ?? 0), 0);
  } catch {
    /* down */
  }
  return { url: VIDEO_LAB_URL, ok, installed: fs.existsSync(path.join(VIDEO_LAB, "package.json")), waiting };
};

let starting: Promise<boolean> | null = null;

/** Start the Video Lab's monitor in the background (survives Labs restarts) and wait until it answers. */
export const startVideoLab = () =>
  (starting ??= (async () => {
    if (await videoLabUp()) return true;
    if (!fs.existsSync(path.join(VIDEO_LAB, "package.json"))) throw new Error(t("Can't find the Video Lab in {dir}", { dir: VIDEO_LAB }));
    const out = fs.openSync(VIDEO_LAB_LOG, "a");
    spawnNpm(["run", "lab"], { cwd: VIDEO_LAB, detached: true, stdio: ["ignore", out, out], env: videoLabEnv(), windowsHide: true }).unref();
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      if (await videoLabUp()) return true;
    }
    throw new Error(t("The Video Lab didn't start within 60 s. See {log}", { log: VIDEO_LAB_LOG }));
  })().finally(() => (starting = null)));

/** A new video in the editor (it must be running; started here if not), with a brief Claude starts from. */
export const createVideo = async (b: { title: string; prompt: string; funnel?: string; language?: string; format?: string }) => {
  await startVideoLab().catch(() => {});
  const r = await fetch(`${VIDEO_LAB_URL}/api/projects`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(b),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!r) throw new Error(t("The editor isn't answering. Open the Videos tab and start it from there."));
  const j = (await r.json()) as { id?: string; error?: string };
  if (!r.ok || !j.id) throw new Error(j.error ?? t("The editor refused the video"));
  return { id: j.id };
};
