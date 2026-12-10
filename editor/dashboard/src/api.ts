import { t } from "./i18n";
import type { Analysis } from "../../src/lab/analysis";
import type { Asset } from "../../src/lab/library";
import type { Review } from "../../src/lab/review";
import type { Project, Word } from "../../src/lab/schema";
import type { Handoff } from "../../scripts/lib/handoff";
import type { HistoryView } from "../../scripts/lib/history";
import type { Filmstrip } from "../../scripts/lib/strips";

export type ProjectSummary = {
  id: string;
  title: string;
  status: string;
  updated: string;
  funnel: string;
  poster: string | null;
  /** Open questions from Claude. */
  waiting: number;
  /** When Claude last logged something (ISO), for "Claude is working". */
  lastActivity: string | null;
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

export const api = {
  create: (b: { title: string; prompt: string; funnel?: string; language?: string }) => req<{ id: string }>("/api/projects", { method: "POST", body: JSON.stringify(b) }),
  upload: uploadWithProgress,
  projects: () => req<ProjectSummary[]>("/api/projects"),
  project: (id: string) => req<Detail>(`/api/projects/${enc(id)}`),
  answer: (id: string, decision: string, answer: string, note?: string) =>
    req(`/api/projects/${enc(id)}/decisions/${enc(decision)}`, { method: "POST", body: JSON.stringify({ answer, note }) }),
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
