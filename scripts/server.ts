/**
 * Labs, the Ideas half: what works for you (profile), ideas built on it, saved references. "Make this" hands an
 * idea to the editor (editor/, the Videos half) as a new video.
 *   npm run lab   →  http://localhost:4500
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { createServer as createVite } from "vite";
import { cancelRequest, generateIdeas, ideaResults, makeVideo, removeIdea, requestIdeas, vote } from "../src/ideas.ts";
import { addInspo, analyze, toolStatus } from "../src/inspo.ts";
import { llmStatus } from "../src/llm.ts";
import { gatherEvidence } from "../src/evidence.ts";
import { autoProfile, buildProfile, profileNotes, profileState, readProfile, requestProfile, saveProfileNotes } from "../src/profile.ts";
import { INSPO, MEMORY, REPO, inspoDir, listInspo, loadIdeas, loadRequests, loadInspo, log, readLog, saveInspo } from "../src/store.ts";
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

/** How big the engine's memory is, for the Ideas page. */
const counts = async () => {
  const [ev, refs, ideas] = await Promise.all([gatherEvidence(), listInspo(), loadIdeas()]);
  return {
    videos: ev.items.length,
    results: ev.ranked.length,
    winners: ev.winners.length,
    refs: refs.filter((x) => x.breakdown).length,
    ideas: ideas.length,
    votes: ideas.filter((i) => i.vote).length,
  };
};

const api = async (req: IncomingMessage, res: ServerResponse, url: URL) => {
  const [r0, id, r2, r3, r4] = url.pathname.split("/").filter(Boolean).slice(1).map(decodeURIComponent);
  const m = req.method ?? "GET";
  // ids map to folders: never let one climb out of inspiration/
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
    const [llm, memory] = await Promise.all([llmStatus(), counts()]);
    return json(res, 200, { llm, tools: toolStatus(), memory });
  }
  if (r0 === "activity") return json(res, 200, (await readLog()).slice(0, 40));

  // ── Video Lab (the Edit tab) ──
  if (r0 === "video-lab" && !id && m === "GET") return json(res, 200, await videoLabStatus());
  if (r0 === "video-lab" && id === "start" && m === "POST") {
    await startVideoLab();
    return json(res, 200, await videoLabStatus());
  }

  // ── What works for you ──
  if (r0 === "profile") {
    if (m === "GET") {
      const ev = await gatherEvidence();
      const md = await readProfile();
      const top = (xs: typeof ev.ranked) => xs.slice(0, 3).map((i) => ({ ref: i.ref, title: i.title, x: i.x, views: i.views, url: i.url }));
      // Every [ref] the profile cites, so the page can show what it rests on.
      const refs = Object.fromEntries(ev.items.map((i) => [i.ref, { title: i.title, x: i.x ?? null, url: i.url ?? null }]));
      for (const x of await listInspo()) refs[x.id] = { title: x.breakdown?.format ?? x.caption?.slice(0, 60) ?? x.id, x: null, url: x.url ?? null };
      return json(res, 200, { md, notes: profileNotes(md), state: await profileState(ev), baseline: ev.baseline, account: ev.account, videos: ev.items.length, results: ev.ranked.length, winners: top(ev.winners), refs });
    }
    if (m === "PUT") {
      await saveProfileNotes(String((await body(req)).notes ?? ""));
      return json(res, 200, { ok: true });
    }
    if (m === "POST") {
      const b = await body(req);
      if (b.engine === "claude") return json(res, 201, { request: await requestProfile() });
      return json(res, 200, { md: await buildProfile() });
    }
  }

  // ── Ideas ──
  if (r0 === "ideas") {
    if (!id && m === "GET") return json(res, 200, await ideaResults((await loadIdeas()).slice().reverse()));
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
    if (id && r2 === "video" && m === "POST") return json(res, 201, await makeVideo(id));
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

/** Server-sent "change" events whenever inspiration or memory change on disk (UI, CLI, the editor or Claude). */
const events = (req: IncomingMessage, res: ServerResponse) => {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
  res.write("retry: 2000\n\n");
  let t: ReturnType<typeof setTimeout> | undefined;
  const ping = (_e: string, f: string | null) => {
    if (f?.endsWith(".tmp")) return;
    clearTimeout(t);
    t = setTimeout(() => res.write(`event: change\ndata: ${Date.now()}\n\n`), 200);
  };
  const ws = [INSPO, MEMORY].map((d) => (fs.mkdirSync(d, { recursive: true }), fs.watch(d, { recursive: true }, ping)));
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
    console.log(`Text model: ${llm.ok ? `${llm.provider} ${llm.model}` : `not ready (${llm.hint})`}`);
  });
  // New results (the editor syncs Instagram): learn what works for you again, when a model is available.
  const learnSoon = () => void autoProfile().catch(() => {});
  setTimeout(learnSoon, 20_000);
  setInterval(learnSoon, 30 * 60_000);
};

void main();
