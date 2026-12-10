import { t } from "./i18n";
import type { Analysis } from "../../src/lab/analysis";
import type { Asset } from "../../src/lab/library";
import type { Review } from "../../src/lab/review";
import type { Project, Word } from "../../src/lab/schema";
import type { Handoff } from "../../scripts/lib/handoff";
import type { HistoryView } from "../../scripts/lib/history";
import type { Filmstrip } from "../../scripts/lib/strips";
import type { IgData } from "../../../shared/instagram.ts";

export type ProjectSummary = {
  id: string;
  title: string;
  status: string;
  updated: string;
  funnel: string;
  format: "vertical" | "horizontal";
  /** Length of the edit (0 before there is footage). */
  durationMs: number;
  poster: string | null;
  /** Open questions from Claude. */
  waiting: number;
  /** When Claude last logged something (ISO), for "Claude is working". */
  lastActivity: string | null;
  /** The linked Instagram post's latest numbers (Results). */
  ig: { views: number | null; watchPct: number | null; url: string } | null;
};
export type Detail = {
  project: Project;
  transcripts: Record<string, Word[]>;
  analysis?: Analysis;
  assets: Record<string, Asset>;
  review: Review;
  exports: { name: string; size: number; mtime: string; url: string }[];
  score: number | null;
  todo: { level: "warn" | "fail"; title: string }[];
  brief: string;
  inbox: { name: string; size: number; kind: string; url: string }[];
  handoff: Handoff | null;
  history: HistoryView;
};

const req = async <T,>(url: string, init?: RequestInit): Promise<T> => {
  const r = await fetch(url, { headers: { "content-type": "application/json" }, ...init });
  const body = await r.json();
  if (!r.ok) throw new Error(body.error ?? r.statusText);
  return body as T;
};
const enc = encodeURIComponent;

/** Upload one file to the project's inbox with progress (XHR: fetch can't report upload progress). */
const uploadWithProgress = (id: string, file: File, onProgress: (fraction: number) => void) =>
  new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", `/api/projects/${enc(id)}/inbox?name=${enc(file.name)}`);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => (x.status < 300 ? (onProgress(1), resolve()) : reject(new Error(t("Upload failed: {name} ({status})", { name: file.name, status: x.status }))));
    x.onerror = () => reject(new Error(t("Upload failed: {name}", { name: file.name })));
    x.send(file);
  });

export type Instagram = IgData & { connected: boolean; videos: { id: string; title: string }[] };

export const api = {
  addPostLink: (id: string, url: string) => req<{ ok: true }>(`/api/projects/${enc(id)}/links`, { method: "POST", body: JSON.stringify({ url }) }),
  removePostLink: (id: string, platform: string) => req<{ ok: true }>(`/api/projects/${enc(id)}/links/${enc(platform)}`, { method: "DELETE" }),
  instagram: () => req<Instagram>("/api/instagram"),
  igSync: () => req<{ ok: true }>("/api/instagram/sync", { method: "POST" }),
  igConnect: (token: string) => req<{ ok: true }>("/api/instagram/token", { method: "POST", body: JSON.stringify({ token }) }),
  igDisconnect: () => req<{ ok: true }>("/api/instagram/token", { method: "DELETE" }),
  /** video: an id, null = none of my videos, undefined = let Labs guess again. */
  igLink: (post: string, video: string | null | undefined) => req<{ ok: true }>("/api/instagram/link", { method: "POST", body: JSON.stringify({ post, video }) }),
  create: (b: { title: string; prompt: string; funnel?: string; language?: string; format?: string }) => req<{ id: string }>("/api/projects", { method: "POST", body: JSON.stringify(b) }),
  upload: uploadWithProgress,
  projects: () => req<ProjectSummary[]>("/api/projects"),
  project: (id: string) => req<Detail>(`/api/projects/${enc(id)}`),
  answer: (id: string, decision: string, answer: string, note?: string) =>
    req(`/api/projects/${enc(id)}/decisions/${enc(decision)}`, { method: "POST", body: JSON.stringify({ answer, note }) }),
  /** Remove one of Claude's questions (asked or answered). */
  removeDecision: (id: string, decision: string) => req(`/api/projects/${enc(id)}/decisions/${enc(decision)}`, { method: "DELETE" }),
  /** Move a video to projects/.trash (its footage stays). */
  trashProject: (id: string) => req<{ trashed: string }>(`/api/projects/${enc(id)}`, { method: "DELETE" }),
  addNote: (id: string, atMs: number, text: string) => req(`/api/projects/${enc(id)}/notes`, { method: "POST", body: JSON.stringify({ atMs, text }) }),
  /** Timeline editor: save a change (already applied with src/lab/ops.ts) as one labelled undo step. */
  saveProject: (id: string, project: Project, label: string) =>
    req<{ project: Project; history: HistoryView }>(`/api/projects/${enc(id)}`, { method: "PUT", body: JSON.stringify({ project, label }) }),
  /** Play clip i at `factor` (×1 = original): the server renders a speed copy and saves it as one undo step. */
  speed: (id: string, i: number, factor: number) =>
    req<{ project: Project; history: HistoryView }>(`/api/projects/${enc(id)}/speed`, { method: "POST", body: JSON.stringify({ i, factor }) }),
  undo: (id: string) => req<{ project: Project; history: HistoryView }>(`/api/projects/${enc(id)}/undo`, { method: "POST" }),
  redo: (id: string) => req<{ project: Project; history: HistoryView }>(`/api/projects/${enc(id)}/redo`, { method: "POST" }),
  filmstrips: (id: string) => req<Record<string, Filmstrip>>(`/api/projects/${enc(id)}/filmstrips`),
  peaks: (assetId: string) => req<{ hopMs: number; db: number[] }>(`/api/peaks/${enc(assetId)}`),
  library: (types: string) => req<Asset[]>(`/api/library?type=${enc(types)}`),
  handoff: (id: string, text: string) => req<Handoff>(`/api/projects/${enc(id)}/handoff`, { method: "POST", body: JSON.stringify({ text }) }),
  resolveNote: (id: string, noteId: string, resolved: boolean) =>
    req(`/api/projects/${enc(id)}/notes/${enc(noteId)}`, { method: "POST", body: JSON.stringify({ resolved }) }),
};

/** Subscribe to live changes (Claude editing files, renders finishing). */
export const subscribe = (id: string | null, onChange: () => void, onStatus: (live: boolean) => void) => {
  const es = new EventSource(`/api/events${id ? `?id=${enc(id)}` : ""}`);
  es.addEventListener("change", onChange);
  es.onopen = () => onStatus(true);
  es.onerror = () => onStatus(false);
  return () => es.close();
};
