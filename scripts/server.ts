/**
 * Content Lab: ideas → storyboards → shoot plans.
 *   npm run lab   →  http://localhost:4500
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { createServer as createVite } from "vite";
import { planMarkdown, sendToVideoLab } from "../src/export.ts";
import { cancelRequest, generateIdeas, learn, removeIdea, requestIdeas, vote } from "../src/ideas.ts";
import { autoProvider, jobs, providerStatus, queueDraw, sketchMissing, type Provider } from "../src/images/index.ts";
import { addInspo, analyze, toolStatus } from "../src/inspo.ts";
import { SKETCH_STYLES } from "../src/knowledge.ts";
import { llmStatus } from "../src/llm.ts";
import { gatherMemory, performance } from "../src/memory.ts";
import {
  INSPO,
  LEARNINGS_FILE,
  MEMORY,
  PLANS,
  REPO,
  framesDir,
  inspoDir,
  listInspo,
  listPlans,
  loadIdeas,
  loadRequests,
  loadInspo,
  loadPlan,
  log,
  readLog,
  readText,
  saveIdeas,
  saveInspo,
  savePlan,
} from "../src/store.ts";
import { blankShot, revise, shootOrder, storyboard } from "../src/storyboard.ts";
import type { Plan } from "../src/types.ts";
import { publicConfig, saveLanguage } from "../shared/workspace.ts";
import { startVideoLab, videoLabStatus } from "../src/videolab.ts";
import { t } from "../shared/i18n.ts";

const PORT = Number(process.env.PORT ?? 4500);
const HOST = process.env.LAB_HOST ?? "127.0.0.1";

const json = (res: ServerResponse, code: number, body: unknown) => {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};
const body = async (req: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
};
const MIME: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".mp4": "video/mp4", ".mov": "video/quicktime" };
const sendFile = (res: ServerResponse, root: string, rel: string) => {
  const f = path.resolve(root, rel);
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f)) return json(res, 404, { error: t("Not found") });
  res.writeHead(200, { "content-type": MIME[path.extname(f).toLowerCase()] ?? "application/octet-stream", "cache-control": "max-age=31536000, immutable" });
  fs.createReadStream(f).pipe(res);
};
/** Never delete: move to a .trash folder you can empty yourself. */
const trash = async (root: string, id: string) => {
  const dest = path.join(root, ".trash", `${id}-${Date.now()}`);
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  await fsp.rename(path.join(root, id), dest);
};

const planSummary = (p: Plan) => {
  const cover = p.shots.find((s) => s.pick && !s.pick.endsWith(".svg"))?.pick ?? p.shots[0]?.pick;
  return {
    id: p.id,
    title: p.title,
    status: p.status,
    funnel: p.funnel,
    updated: p.updated,
    logline: p.logline,
    shots: p.shots.length,
    cover: cover ? `/frames/${p.id}/${cover}` : null,
    score: performance(p.stats),
  };
};

const newPlan = async (b: Record<string, any>) => {
  const plan = await storyboard(String(b.idea), { title: b.title, funnel: b.funnel, extra: b.extra, source: b.source });
  await sketchMissing(plan);
  if (b.draw !== "none") await queueDraw(plan.id, { provider: (b.draw as Provider) ?? "auto", style: b.style ?? "pencil" });
  return loadPlan(plan.id);
};

const api = async (req: IncomingMessage, res: ServerResponse, url: URL) => {
  const [r0, id, r2, r3, r4] = url.pathname.split("/").filter(Boolean).slice(1).map(decodeURIComponent);
  const m = req.method ?? "GET";
  // ids map to folders: never let one climb out of plans/ or inspiration/
  if (id && (!/^[\w.\-]+$/.test(id) || id.startsWith("."))) return json(res, 400, { error: t("Invalid id") });

  if (r0 === "events") return events(req, res);
  if (r0 === "workspace" && m === "GET") return json(res, 200, publicConfig());
  // БГ / EN in the header: save the language, answer, then the servers restart in it (they watch the theme).
  if (r0 === "workspace" && id === "language" && m === "POST") {
    const { language } = await body(req);
    if (language !== "en" && language !== "bg") return json(res, 400, { error: t("Unknown language") });
    if (language === publicConfig().language) return json(res, 200, { language, restarting: false });
    if (process.env.LAB_LANG) return json(res, 409, { error: t("LAB_LANG in .env decides the language: remove it to switch here.") });
    json(res, 200, { language, restarting: true });
    // After the answer is out: saving restarts this server.
    setTimeout(() => saveLanguage(language), 200);
    return;
  }
  if (r0 === "status") {
    const [llm, images, mem] = await Promise.all([llmStatus(), providerStatus(), gatherMemory()]);
    return json(res, 200, { llm, images, auto: await autoProvider(), tools: toolStatus(), styles: Object.fromEntries(Object.entries(SKETCH_STYLES).map(([k, v]) => [k, t(v.label)])), memory: mem.counts });
  }
  if (r0 === "activity") return json(res, 200, (await readLog()).slice(0, 40));

  // ── Video Lab (the Edit tab) ──
  if (r0 === "video-lab" && !id && m === "GET") return json(res, 200, await videoLabStatus());
  if (r0 === "video-lab" && id === "start" && m === "POST") {
    await startVideoLab();
    return json(res, 200, await videoLabStatus());
  }

  // ── Plans ──
  if (r0 === "plans") {
    if (!id && m === "GET") return json(res, 200, (await listPlans()).map(planSummary));
    if (!id && m === "POST") {
      const b = await body(req);
      if (!String(b.idea ?? "").trim()) return json(res, 400, { error: t("Describe the idea first") });
      return json(res, 201, await newPlan(b));
    }
    if (id && !r2 && m === "GET") {
      const p = await loadPlan(id);
      return json(res, 200, { plan: p, jobs: jobs.filter((j) => j.planId === id), order: shootOrder(p), markdown: planMarkdown(p) });
    }
    if (id && !r2 && m === "PUT") {
      const b = (await body(req)) as Plan;
      const cur = await loadPlan(id);
      const newStats = b.stats?.views && JSON.stringify(b.stats) !== JSON.stringify(cur.stats);
      const saved = await savePlan({ ...b, id });
      if (newStats) {
        await log(t("Results for “{title}” saved: learning from them", { title: cur.title }), "done", id);
        void learn().catch((e) => log(t("Learning failed: {error}", { error: (e as Error).message }), "warn"));
      }
      return json(res, 200, saved);
    }
    if (id && !r2 && m === "DELETE") {
      await trash(PLANS, id);
      await log(t("Moved {id} to plans/.trash", { id }), undefined, id);
      return json(res, 200, { ok: true });
    }
    if (r2 === "revise" && m === "POST") {
      const b = await body(req);
      const p = await sketchMissing(await revise(id, String(b.note)));
      const fresh = p.shots.filter((s) => !s.frames.some((f) => f.provider !== "sketch")).map((s) => s.id);
      if (fresh.length && b.draw !== "none") await queueDraw(id, { shotIds: fresh, provider: b.draw ?? "auto", style: b.style });
      return json(res, 200, p);
    }
    if (r2 === "draw" && m === "POST") {
      const b = await body(req);
      return json(res, 200, await queueDraw(id, { shotIds: b.shotIds, provider: b.provider ?? "auto", style: b.style }));
    }
    if (r2 === "shots" && !r3 && m === "POST") {
      const b = await body(req);
      const p = await loadPlan(id);
      const at = Number.isInteger(b.after) ? b.after + 1 : p.shots.length;
      p.shots.splice(at, 0, blankShot());
      return json(res, 200, await sketchMissing(await savePlan(p)));
    }
    if (r2 === "video-lab" && m === "POST") {
      const p = await loadPlan(id);
      const out = await sendToVideoLab(p);
      p.status = p.status === "planned" ? "ready" : p.status;
      await savePlan(p);
      await log(t("Sent to the Video Lab as {id}", { id: out.id }), "done", id);
      return json(res, 200, out);
    }
  }

  // ── Ideas ──
  if (r0 === "ideas") {
    if (!id && m === "GET") return json(res, 200, (await loadIdeas()).slice().reverse());
    if (id === "generate" && m === "POST") {
      const b = await body(req);
      // "Claude in the chat" mode: file a request and return right away; Claude answers it from the chat.
      if (b.engine === "claude") return json(res, 201, { request: await requestIdeas(b) });
      return json(res, 200, await generateIdeas(b));
    }
    if (id === "requests" && !r2 && m === "GET") return json(res, 200, (await loadRequests()).filter((r) => r.status === "pending"));
    if (id === "requests" && r2 && m === "DELETE") {
      await cancelRequest(r2);
      return json(res, 200, { ok: true });
    }
    if (id && r2 === "vote" && m === "POST") return json(res, 200, await vote(id, (await body(req)).v));
    if (id && !r2 && m === "DELETE") {
      await removeIdea(id);
      return json(res, 200, { ok: true });
    }
    if (id && r2 === "plan" && m === "POST") {
      const ideas = await loadIdeas();
      const idea = ideas.find((i) => i.id === id);
      if (!idea) return json(res, 404, { error: t("No such idea") });
      const b = await body(req);
      const p = await newPlan({
        idea: `${idea.title}\n\n${t("Hook")}: ${idea.hook}\n\n${idea.concept}\n\n${t("Attention grabber")}: ${idea.grabber}`,
        funnel: idea.funnel,
        source: { ideaId: idea.id, inspoIds: idea.inspiredBy.filter((x) => x.match(/^\d{4}-/)) },
        draw: b.draw,
        style: b.style,
      });
      idea.planId = p.id;
      idea.vote ??= 1; // planning it is the strongest "yes"
      await saveIdeas(ideas);
      return json(res, 201, p);
    }
  }
  if (r0 === "learnings") {
    if (m === "GET") return json(res, 200, { md: await readText(LEARNINGS_FILE) });
    if (m === "PUT") {
      await fsp.mkdir(MEMORY, { recursive: true });
      await fsp.writeFile(LEARNINGS_FILE, String((await body(req)).md ?? ""));
      return json(res, 200, { ok: true });
    }
    if (m === "POST") return json(res, 200, { md: await learn() });
  }

  // ── Inspiration ──
  if (r0 === "inspo") {
    if (!id && m === "GET") return json(res, 200, await listInspo());
    if (!id && m === "POST") {
      const b = await body(req);
      const urls: string[] = String(b.urls ?? b.url ?? "").match(/https?:\/\/\S+/g) ?? [];
      if (!urls.length) return json(res, 400, { error: t("Paste a TikTok / Instagram / YouTube link") });
      const xs = [];
      for (const u of urls) {
        const x = await addInspo({ url: u, note: b.note });
        if (x.status === "new") analyze(x.id);
        xs.push(x);
      }
      return json(res, 201, xs);
    }
    if (id === "upload" && m === "POST") {
      const name = path.basename(url.searchParams.get("name") ?? "file");
      const x = await addInspo({ fileName: name, note: url.searchParams.get("note") ?? undefined });
      await pipeline(req, fs.createWriteStream(path.join(inspoDir(x.id), name.replace(/[^\w.\-]+/g, "_"))));
      analyze(x.id);
      return json(res, 201, x);
    }
    if (id && r2 === "retry" && m === "POST") {
      analyze(id);
      return json(res, 200, { ok: true });
    }
    if (id && !r2 && m === "PATCH") {
      const x = await loadInspo(id);
      const b = await body(req);
      if ("liked" in b) x.liked = Boolean(b.liked);
      if ("note" in b) x.note = String(b.note);
      return json(res, 200, await saveInspo(x));
    }
    if (id && !r2 && m === "DELETE") {
      await trash(INSPO, id);
      return json(res, 200, { ok: true });
    }
    if (id && r2 === "ideas" && m === "POST") {
      const x = await loadInspo(id);
      const topic = t("Use the format of the saved reference [{id}]: {format}. {steal}", { id: x.id, format: x.breakdown?.format ?? "", steal: x.breakdown?.stealThis ?? "" });
      return json(res, 200, await generateIdeas({ count: 3, topic, wild: 0 }));
    }
  }
  void r4;
  return json(res, 404, { error: t("Not found") });
};

/** Server-sent "change" events whenever plans, inspiration or memory change on disk (UI, CLI or Claude). */
const events = (req: IncomingMessage, res: ServerResponse) => {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
  res.write("retry: 2000\n\n");
  let t: ReturnType<typeof setTimeout> | undefined;
  const ping = (_e: string, f: string | null) => {
    if (f?.endsWith(".tmp")) return;
    clearTimeout(t);
    t = setTimeout(() => res.write(`event: change\ndata: ${Date.now()}\n\n`), 200);
  };
  const ws = [PLANS, INSPO, MEMORY].map((d) => (fs.mkdirSync(d, { recursive: true }), fs.watch(d, { recursive: true }, ping)));
  const ka = setInterval(() => res.write(": ka\n\n"), 25000);
  req.on("close", () => {
    ws.forEach((w) => w.close());
    clearInterval(ka);
    clearTimeout(t);
  });
};

const main = async () => {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    try {
      if (url.pathname.startsWith("/api/")) return await api(req, res, url);
      const [, kind, id, ...rest] = url.pathname.split("/").map(decodeURIComponent);
      const safeId = id && /^[\w.\-]+$/.test(id) && !id.startsWith(".");
      if (kind === "frames" && safeId) return sendFile(res, framesDir(id), rest.join("/"));
      if (kind === "inspo-files" && safeId) return sendFile(res, inspoDir(id), rest.join("/"));
      // Bookmarklet / iOS Shortcut: open http://<mac>:4500/add?url=<link>&note=…
      if (kind === "add") {
        const x = await addInspo({ url: url.searchParams.get("url") ?? "", note: url.searchParams.get("note") ?? undefined });
        if (x.status === "new") analyze(x.id);
        res.writeHead(302, { location: "/#/inspiration" });
        return res.end();
      }
      vite.middlewares(req, res);
    } catch (e) {
      json(res, 500, { error: (e as Error).message });
    }
  });
  // Live reload rides on this server's own port. Vite's default (a separate port, 24678) is also
  // taken by the Video Lab's dashboard, and the page then reloads itself in a loop.
  const vite = await createVite({
    configFile: path.join(REPO, "app/vite.config.ts"),
    server: { middlewareMode: true, ws: { server } },
    appType: "spa",
  });
  server.listen(PORT, HOST, async () => {
    const llm = await llmStatus();
    console.log(`labs → http://localhost:${PORT}`);
    console.log(`Text model: ${llm.ok ? `${llm.provider} ${llm.model}` : `not ready (${llm.hint})`} · Sketches: ${await autoProvider()}`);
  });
};

void main();
