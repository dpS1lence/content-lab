/**
 * Video Lab monitor: watch Claude build a video, see previews, pick options, leave notes.
 *   npm run lab   →  http://localhost:4400
 * Writes: decision answers and notes (review.json), and the timeline editor's changes to project.json
 * (PUT /api/projects/:id; clip speed: POST /api/projects/:id/speed), which the user hands to Claude with POST /api/projects/:id/handoff.
 */
import fs from "node:fs";
import { createServer as createHttp, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { createServer as createVite } from "vite";
import { t } from "../../shared/i18n.ts";
import { analyze } from "../src/lab/retention";
import { totalDurationMs } from "../src/lab/timeline";
import { referencedAssets } from "../src/lab/sound";
import { loadAnalysis } from "./lib/analyze";
import { assetsFor, loadLibrary } from "./lib/library";
import { createHandoff, ensureBase, loadHandoff } from "./lib/handoff";
import { speedClip } from "./lib/speed";
import { commitEdit, loadHistory, redoEdit, undoEdit } from "./lib/history";
import { assetPeaks, filmstrips } from "./lib/strips";
import { addNote, answer, loadReview, log, removeDecision, setNoteResolved } from "./lib/review";
import {
  FOOTAGE_ROOT,
  REPO,
  createProject,
  exec,
  exportsDir,
  inboxDir,
  inboxPath,
  listExports,
  listInbox,
  listProjects,
  trashProject,
  loadProject,
  loadTranscripts,
  projectDir,
  readBrief,
  workDir,
  writeBrief,
} from "./lib/store";
import { PROJECTS } from "../../shared/workspace";
import { Project } from "../src/lab/schema";
import { IG_FILE, checkIgToken, clearIgToken, igConnected, loadIg, postFor, setIgToken, watchPct } from "../../shared/instagram.ts";
import { addPostLink, candidates, removePostLink, setLink, startIgSchedule, syncAndLink } from "./lib/instagram";
import { pipeline } from "node:stream/promises";

const PORT = Number(process.env.PORT ?? 4400);

const json = (res: ServerResponse, code: number, body: unknown) => {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};
const readBody = async (req: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
};
/**
 * The picture on a video's card: the first clip's poster, or, once the raw footage is cleaned up, a frame of the
 * finished video (the newest export, else the last preview), cut once into exports/_poster.jpg.
 */
const exportPoster = new Map<string, Promise<string | null>>();
const posterFromExport = (id: string) => {
  const dir = exportsDir(id);
  const out = path.join(dir, "_poster.jpg");
  const newest = (re: RegExp) => {
    try {
      return fs
        .readdirSync(dir)
        .filter((f) => re.test(f))
        .map((f) => ({ f, at: fs.statSync(path.join(dir, f)).mtimeMs }))
        .sort((a, b) => b.at - a.at)[0];
    } catch {
      return undefined;
    }
  };
  const src = newest(/-(vertical|horizontal|site|square)[^/]*\.mp4$/) ?? newest(/^_preview\.mp4$/);
  if (!src) return Promise.resolve(null);
  const url = `/footage/${id}/exports/_poster.jpg?v=${Math.round(src.at)}`;
  if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= src.at) return Promise.resolve(url);
  const key = `${id}:${src.f}:${src.at}`;
  if (!exportPoster.has(key))
    exportPoster.set(
      key,
      exec("ffmpeg", ["-y", "-v", "error", "-ss", "1", "-i", path.join(dir, src.f), "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4", out])
        .then(() => url)
        .catch(() => null),
    );
  return exportPoster.get(key)!;
};
const posterFor = async (id: string, footageId?: string) =>
  footageId && fs.existsSync(path.join(workDir(id), footageId, "poster.jpg")) ? `/footage/${id}/work/${footageId}/poster.jpg` : posterFromExport(id);

const api = async (req: IncomingMessage, res: ServerResponse, url: URL) => {
  const [r0, id, r2, r3] = url.pathname.split("/").filter(Boolean).slice(1).map(decodeURIComponent);
  const m = req.method ?? "GET";

  if (r0 === "events") return events(req, res, url.searchParams.get("id"));
  if (r0 === "library" && m === "GET") {
    // Assets the timeline can add: sound effects, elements, stickers.
    const types = (url.searchParams.get("type") ?? "sfx").split(",");
    const all = await loadLibrary();
    return json(res, 200, all.filter((a) => types.includes(a.type)));
  }
  if (r0 === "peaks" && id && m === "GET") {
    const peaks = await assetPeaks(id);
    return peaks ? json(res, 200, peaks) : json(res, 404, { error: "not found" });
  }
  if (r0 === "instagram") {
    // Results: the connected account's posts and numbers (shared/instagram.ts), linked to the videos.
    if (!id && m === "GET") {
      const d = loadIg();
      const videos = (await candidates()).map(({ id: vid, title }) => ({ id: vid, title }));
      return json(res, 200, { connected: igConnected(), ...d, videos });
    }
    if (id === "sync" && m === "POST") {
      try {
        await syncAndLink();
      } catch (e) {
        return json(res, 400, { error: (e as Error).message });
      }
      return json(res, 200, { ok: true });
    }
    if (id === "token" && m === "POST") {
      const token = String((await readBody(req)).token ?? "").trim();
      if (token.length < 20) return json(res, 400, { error: t("That doesn't look like an access token.") });
      try {
        await checkIgToken(token); // a token Instagram refuses never reaches the .env
      } catch (e) {
        return json(res, 400, { error: (e as Error).message });
      }
      setIgToken(token);
      try {
        await syncAndLink();
      } catch (e) {
        return json(res, 200, { ok: true, warning: (e as Error).message });
      }
      return json(res, 200, { ok: true });
    }
    if (id === "token" && m === "DELETE") {
      clearIgToken();
      return json(res, 200, { ok: true });
    }
    if (id === "link" && m === "POST") {
      const b = await readBody(req);
      await setLink(String(b.post), b.video === undefined ? undefined : b.video ? String(b.video) : null);
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: "not found" });
  }
  if (r0 !== "projects") return json(res, 404, { error: "not found" });

  if (!id && m === "POST") {
    // "+ New video" in the monitor: title + brief now, files follow via /inbox uploads.
    const b = await readBody(req);
    const title = String(b.title ?? "").trim();
    if (!title) return json(res, 400, { error: "Title is required" });
    const funnel = ["tofu", "mofu", "bofu"].includes(b.funnel) ? b.funnel : undefined;
    const language = b.language === "en" ? "en" : "bg";
    const format = b.format === "horizontal" ? "horizontal" : "vertical";
    const p = await createProject(title, {
      language,
      format,
      outputs: [format],
      ...(funnel ? { strategy: { funnel, framework: "freeform", script: [] } } : {}),
    } as Partial<Project>);
    await writeBrief(p.id, `# ${title}\n\n${String(b.prompt ?? "").trim() || "(no prompt yet)"}\n${funnel ? `\nFunnel: ${funnel.toUpperCase()}` : "\nFunnel: let Claude decide"}\nLanguage: ${language === "en" ? "English" : "Bulgarian"}\nFormat: ${format === "horizontal" ? "horizontal 16:9 (1920×1080)" : "vertical 9:16 (1080×1920)"}\n`);
    await log(p.id, `New video created from the monitor: “${title}”. Waiting for Claude in a new chat.`, "done");
    return json(res, 201, p);
  }

  if (!id) {
    const all = await listProjects();
    const ig = loadIg();
    // For the video list: how many questions wait for the user, and when Claude last did something.
    const summaries = await Promise.all(
      all.map(async (p) => {
        const r = await loadReview(p.id);
        return {
          id: p.id,
          title: p.title,
          status: p.status,
          updated: p.updated,
          funnel: p.strategy.funnel,
          format: p.format,
          durationMs: p.footage.length ? Math.round(totalDurationMs(p)) : 0,
          poster: await posterFor(p.id, p.footage[0]?.id),
          waiting: r.decisions.filter((x) => !x.answer).length,
          lastActivity: r.activity.at(-1)?.at ?? null,
          ig: (() => {
            const post = postFor(ig, p.id);
            return post ? { views: post.numbers.views ?? null, watchPct: watchPct(post) ?? null, url: post.permalink } : null;
          })(),
        };
      }),
    );
    return json(res, 200, summaries);
  }

  if (!r2 && m === "GET") {
    const p = await loadProject(id);
    const transcripts = await loadTranscripts(p);
    const assets = await assetsFor(referencedAssets(p));
    const analysis = await loadAnalysis(p);
    const { score, checks } = analyze(p, transcripts, assets, analysis);
    return json(res, 200, {
      project: p,
      transcripts,
      analysis,
      assets,
      review: await loadReview(id),
      brief: await readBrief(id),
      inbox: await listInbox(id),
      exports: await listExports(id),
      score: p.footage.length ? score : null,
      todo: checks.filter((c) => c.level !== "ok").map((c) => ({ level: c.level, title: c.title })),
      handoff: (await loadHandoff(id)) ?? null,
      history: await loadHistory(id),
    });
  }

  if (!r2 && m === "DELETE") {
    if (id.startsWith(".")) return json(res, 404, { error: t("Not found") });
    await loadProject(id); // 404s unknown projects
    return json(res, 200, { trashed: await trashProject(id) });
  }

  if (!r2 && m === "PUT") {
    // Timeline editor: the user's change (already applied with src/lab/ops.ts) becomes the edit + an undo step.
    const b = await readBody(req);
    const before = await loadProject(id);
    await ensureBase(before);
    try {
      return json(res, 200, await commitEdit(before, Project.parse({ ...b.project, id }), "you", String(b.label ?? t("Change"))));
    } catch (e) {
      return json(res, 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  if ((r2 === "undo" || r2 === "redo") && m === "POST") {
    await ensureBase(await loadProject(id));
    return json(res, 200, await (r2 === "undo" ? undoEdit(id) : redoEdit(id)));
  }
  if (r2 === "filmstrips" && m === "GET") return json(res, 200, await filmstrips(await loadProject(id)));
  if (r2 === "speed" && m === "POST") {
    // Timeline editor: play clip i faster/slower. Renders a speed copy once (scripts/lib/speed.ts), then commits like any edit.
    const b = await readBody(req);
    const before = await loadProject(id);
    await ensureBase(before);
    try {
      const factor = Number(b.factor);
      const next = await speedClip(before, Number(b.i), factor);
      return json(res, 200, await commitEdit(before, next, "you", t("Clip {n} speed: ×{factor}", { n: Number(b.i) + 1, factor })));
    } catch (e) {
      return json(res, 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }

  if (r2 === "handoff" && m === "POST") {
    const b = await readBody(req);
    const h = await createHandoff(await loadProject(id), String(b.text ?? ""));
    await log(id, t("Timeline sent to Claude ({n} changes)", { n: h.changes.filter((x) => !x.startsWith("[")).length }) + (h.text ? `: “${h.text}”` : ""), "done");
    return json(res, 201, h);
  }

  if (r2 === "inbox" && m === "POST") {
    // Raw body upload, streamed to disk: POST /api/projects/:id/inbox?name=clip.mov
    await loadProject(id); // 404s unknown projects
    const dest = await inboxPath(id, url.searchParams.get("name") ?? "file");
    await pipeline(req, fs.createWriteStream(dest));
    await log(id, `Uploaded ${path.basename(dest)} (${(fs.statSync(dest).size / 1e6).toFixed(1)} MB)`);
    return json(res, 201, { name: path.basename(dest) });
  }

  // Posted: you paste the post's link (marks the video done), or take it away.
  if (r2 === "links" && m === "POST") {
    try {
      await addPostLink(id, String((await readBody(req)).url ?? ""));
    } catch (e) {
      return json(res, 400, { error: (e as Error).message });
    }
    return json(res, 200, { ok: true });
  }
  if (r2 === "links" && r3 && m === "DELETE") {
    await removePostLink(id, r3);
    return json(res, 200, { ok: true });
  }
  if (r2 === "decisions" && r3 && m === "DELETE") return json(res, 200, await removeDecision(id, r3));
  if (r2 === "decisions" && r3 && m === "POST") {
    const b = await readBody(req);
    return json(res, 200, await answer(id, r3, b.answer, b.note));
  }
  if (r2 === "notes" && !r3 && m === "POST") {
    const b = await readBody(req);
    return json(res, 201, await addNote(id, Math.round(b.atMs), String(b.text)));
  }
  if (r2 === "notes" && r3 && m === "POST") {
    const b = await readBody(req);
    return json(res, 200, await setNoteResolved(id, r3, Boolean(b.resolved)));
  }
  return json(res, 404, { error: "not found" });
};

/**
 * Server-sent events: "change" whenever the project folder or its exports change (one video), or any project in the
 * workspace (the list); both also when Instagram's numbers are synced, since views and "posted" show on both.
 */
const events = (req: IncomingMessage, res: ServerResponse, id: string | null) => {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
  res.write("retry: 2000\n\n");
  const dirs = id ? [projectDir(id), exportsDir(id), inboxDir(id)] : [PROJECTS];
  let t: ReturnType<typeof setTimeout> | undefined;
  const ping = () => {
    clearTimeout(t);
    t = setTimeout(() => res.write(`event: change\ndata: ${Date.now()}\n\n`), 250);
  };
  const watchers = dirs.filter((d) => fs.existsSync(d)).map((d) => fs.watch(d, { recursive: true }, ping));
  const igDir = path.dirname(IG_FILE);
  if (fs.existsSync(igDir)) watchers.push(fs.watch(igDir, (_e, f) => String(f ?? "").startsWith(path.basename(IG_FILE)) && ping()));
  const keepAlive = setInterval(() => res.write(": ka\n\n"), 25000);
  req.on("close", () => {
    watchers.forEach((w) => w.close());
    clearInterval(keepAlive);
    clearTimeout(t);
  });
};

const main = async () => {
  const vite = await createVite({ configFile: path.join(REPO, "dashboard/vite.config.ts"), server: { middlewareMode: true }, appType: "spa" });
  createHttp(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      try {
        await api(req, res, url);
      } catch (e) {
        json(res, 500, { error: (e as Error).message });
      }
      return;
    }
    vite.middlewares(req, res);
  }).listen(PORT, () => {
    console.log(`Video Lab monitor → http://localhost:${PORT}`);
    console.log(`Footage root: ${FOOTAGE_ROOT}`);
  });
  startIgSchedule();
};

void main();
