import type { Idea, IdeaRequest, Inspo } from "../../src/types.ts";
import { locale, t } from "./i18n";

export type { Idea, IdeaRequest, Inspo };
export type Status = {
  llm: { provider: string; model: string | null; ok: boolean; hint?: string };
  tools: { ytdlp: boolean; ffmpeg: boolean; whisper: boolean };
  memory: { videos: number; results: number; winners: number; refs: number; ideas: number; votes: number };
};
export type LogLine = { at: string; text: string; kind?: "done" | "warn" | "work"; ref?: string };
/** What an idea builds on, and what became of it. */
export type Basis = { ref: string; kind: "video" | "reference" | "unknown"; title: string | null; x: number | null; url: string | null };
export type IdeaView = Idea & {
  result: { posted: boolean; views: number | null; x: number | null; verdict: string | null; url: string | null } | null;
  basis: Basis[];
};
export type Ref = { title: string; x: number | null; url: string | null };
export type Profile = {
  md: string;
  notes: string;
  state: { exists: boolean; builtAt: string | null; stale: boolean };
  baseline: { views: number; watchPct?: number; posts: number; since: string } | null;
  account: { username: string; followers?: number } | null;
  videos: number;
  results: number;
  winners: { ref: string; title: string; x: number; views: number; url?: string }[];
  refs: Record<string, Ref>;
};

const req = async <T,>(url: string, init?: RequestInit): Promise<T> => {
  const r = await fetch(url, { headers: { "content-type": "application/json" }, ...init });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error ?? r.statusText);
  return body as T;
};
const enc = encodeURIComponent;
const post = <T,>(url: string, b: unknown = {}) => req<T>(url, { method: "POST", body: JSON.stringify(b) });

export const api = {
  status: () => req<Status>("/api/status"),
  activity: () => req<LogLine[]>("/api/activity"),
  /** БГ / EN: the workspace's language. `restarting`: the servers restart in it (reload once they answer). */
  setLanguage: (language: "en" | "bg") => post<{ language: string; restarting: boolean }>("/api/workspace/language", { language }),
  videoLab: () => req<{ url: string; ok: boolean; installed: boolean; waiting?: number }>("/api/video-lab"),
  startVideoLab: () => post<{ url: string; ok: boolean; installed: boolean }>("/api/video-lab/start"),

  profile: () => req<Profile>("/api/profile"),
  learn: (engine: "local" | "claude") => post<{ md: string } | { request: IdeaRequest }>("/api/profile", { engine }),
  saveNotes: (notes: string) => req("/api/profile", { method: "PUT", body: JSON.stringify({ notes }) }),

  ideas: () => req<IdeaView[]>("/api/ideas"),
  generate: (b: { count: number; topic?: string; funnel?: string; wild?: number; engine?: "local" | "claude" }) => post<Idea[] | { request: IdeaRequest }>("/api/ideas/generate", b),
  requests: () => req<IdeaRequest[]>("/api/ideas/requests"),
  cancelRequest: (id: string) => req(`/api/ideas/requests/${enc(id)}`, { method: "DELETE" }),
  vote: (id: string, v: 1 | -1 | 0) => post<Idea>(`/api/ideas/${enc(id)}/vote`, { v }),
  removeIdea: (id: string) => req(`/api/ideas/${enc(id)}`, { method: "DELETE" }),
  makeVideo: (id: string) => post<{ id: string }>(`/api/ideas/${enc(id)}/video`),

  inspo: () => req<Inspo[]>("/api/inspo"),
  addInspo: (urls: string, note: string) => post<Inspo[]>("/api/inspo", { urls, note }),
  uploadInspo: (file: File, note: string) =>
    fetch(`/api/inspo/upload?name=${enc(file.name)}&note=${enc(note)}`, { method: "POST", body: file }).then((r) => r.json() as Promise<Inspo>),
  patchInspo: (id: string, b: { liked?: boolean; note?: string }) => req<Inspo>(`/api/inspo/${enc(id)}`, { method: "PATCH", body: JSON.stringify(b) }),
  retryInspo: (id: string) => post(`/api/inspo/${enc(id)}/retry`),
  deleteInspo: (id: string) => req(`/api/inspo/${enc(id)}`, { method: "DELETE" }),
  ideasFromInspo: (id: string) => post<Idea[]>(`/api/inspo/${enc(id)}/ideas`),
};

/** Live updates: the server pings whenever inspiration or memory change (UI, CLI, the editor or Claude). */
export const subscribe = (onChange: () => void, onStatus: (live: boolean) => void) => {
  const es = new EventSource("/api/events");
  es.addEventListener("change", onChange);
  es.onopen = () => onStatus(true);
  es.onerror = () => onStatus(false);
  return () => es.close();
};

export const inspoUrl = (id: string, file?: string) => (file ? `/inspo-files/${enc(id)}/${enc(file)}` : "");

export const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private mode */
    }
  },
};

export const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return t("just now");
  if (s < 3600) return t("{n} min ago", { n: Math.floor(s / 60) });
  if (s < 86400) return t("{n} h ago", { n: Math.floor(s / 3600) });
  return new Date(iso).toLocaleDateString(locale());
};

/** 21690 → "21.7k" in the workspace's locale. */
export const compact = (n: number) => new Intl.NumberFormat(locale(), { notation: "compact", maximumFractionDigits: 1 }).format(n);
/** 2.3 → "2.3×" with the locale's decimal sign. */
export const times = (x: number) => `${new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(x)}×`;
