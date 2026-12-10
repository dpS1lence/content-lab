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
import { referencedAssets } from "../src/lab/sound";
import { loadAnalysis } from "./lib/analyze";
import { assetsFor, loadLibrary } from "./lib/library";
import { createHandoff, ensureBase, loadHandoff } from "./lib/handoff";
import { speedClip } from "./lib/speed";
import { commitEdit, loadHistory, redoEdit, undoEdit } from "./lib/history";
import { assetPeaks, filmstrips } from "./lib/strips";
import { addNote, answer, loadReview, log, setNoteResolved } from "./lib/review";
import {
  FOOTAGE_ROOT,
  REPO,
  createProject,
  exportsDir,
  inboxDir,
  inboxPath,
  listExports,
  listInbox,
  listProjects,
  loadProject,
  loadTranscripts,
  projectDir,
  readBrief,
  workDir,
  writeBrief,
} from "./lib/store";
import { Project } from "../src/lab/schema";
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
const posterFor = (id: string, footageId?: string) =>
  footageId && fs.existsSync(path.join(workDir(id), footageId, "poster.jpg")) ? `/footage/${id}/work/${footageId}/poster.jpg` : null;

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
  if (r0 !== "projects") return json(res, 404, { error: "not found" });

  if (!id && m === "POST") {
    // "+ New video" in the monitor: title + brief now, files follow via /inbox uploads.
    const b = await readBody(req);
    const title = String(b.title ?? "").trim();
    if (!title) return json(res, 400, { error: "Title is required" });
    const funnel = ["tofu", "mofu", "bofu"].includes(b.funnel) ? b.funnel : undefined;
    const language = b.language === "en" ? "en" : "bg";
    const p = await createProject(title, {
      language,
      ...(funnel ? { strategy: { funnel, framework: "freeform", script: [] } } : {}),
    } as Partial<Project>);
    await writeBrief(p.id, `# ${title}\n\n${String(b.prompt ?? "").trim() || "(no prompt yet)"}\n${funnel ? `\nFunnel: ${funnel.toUpperCase()}` : "\nFunnel: let Claude decide"}\nLanguage: ${language === "en" ? "English" : "Bulgarian"}\n`);
    await log(p.id, `New video created from the monitor: “${title}”. Waiting for Claude in a new chat.`, "done");
    return json(res, 201, p);
  }

  if (!id) {
    const all = await listProjects();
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
          poster: posterFor(p.id, p.footage[0]?.id),
          waiting: r.decisions.filter((x) => !x.answer).length,
          lastActivity: r.activity.at(-1)?.at ?? null,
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

/** Server-sent events: "change" whenever the project folder or its exports change. */
const events = (req: IncomingMessage, res: ServerResponse, id: string | null) => {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
  res.write("retry: 2000\n\n");
  const dirs = id ? [projectDir(id), exportsDir(id), inboxDir(id)] : [path.join(REPO, "projects")];
  let t: ReturnType<typeof setTimeout> | undefined;
  const ping = () => {
    clearTimeout(t);
    t = setTimeout(() => res.write(`event: change\ndata: ${Date.now()}\n\n`), 250);
  };
  const watchers = dirs.filter((d) => fs.existsSync(d)).map((d) => fs.watch(d, { recursive: true }, ping));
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
};

void main();
