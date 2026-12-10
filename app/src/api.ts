import type { Idea, IdeaRequest, Inspo, Plan, Shot } from "../../src/types.ts";
import { locale, t } from "./i18n";

export type { Idea, IdeaRequest, Inspo, Plan, Shot };
export type PlanSummary = { id: string; title: string; status: string; funnel: string; updated: string; logline: string; shots: number; cover: string | null; score: number | null };
export type Job = { planId: string; shotId: string; provider: string; state: "queued" | "drawing" };
export type PlanDetail = { plan: Plan; jobs: Job[]; order: { location: string; seconds: number; shots: { shot: Shot; n: number }[] }[]; markdown: string };
export type Status = {
  llm: { provider: string; model: string | null; ok: boolean; hint?: string };
  images: Record<string, { ok: boolean; label: string; cost: string; hint?: string }>;
  auto: string;
  tools: { ytdlp: boolean; ffmpeg: boolean; whisper: boolean };
  styles: Record<string, string>;
  memory: { plans: number; videoLab: number; inspo: number; ideas: number; votes: number; posted: number };
};
export type LogLine = { at: string; text: string; kind?: "done" | "warn" | "work"; ref?: string };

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
  plans: () => req<PlanSummary[]>("/api/plans"),
  plan: (id: string) => req<PlanDetail>(`/api/plans/${enc(id)}`),
  createPlan: (b: { idea: string; draw?: string; style?: string; funnel?: string }) => post<Plan>("/api/plans", b),
  savePlan: (p: Plan) => req<Plan>(`/api/plans/${enc(p.id)}`, { method: "PUT", body: JSON.stringify(p) }),
  deletePlan: (id: string) => req(`/api/plans/${enc(id)}`, { method: "DELETE" }),
  revise: (id: string, note: string, draw?: string, style?: string) => post<Plan>(`/api/plans/${enc(id)}/revise`, { note, draw, style }),
  draw: (id: string, b: { shotIds?: string[]; provider?: string; style?: string }) => post<{ provider: string; queued: number }>(`/api/plans/${enc(id)}/draw`, b),
  addShot: (id: string, after?: number) => post<Plan>(`/api/plans/${enc(id)}/shots`, { after }),
  /** БГ / EN: the workspace's language. `restarting`: the servers restart in it (reload once they answer). */
  setLanguage: (language: "en" | "bg") => post<{ language: string; restarting: boolean }>("/api/workspace/language", { language }),
  videoLab: () => req<{ url: string; ok: boolean; installed: boolean; waiting?: number }>("/api/video-lab"),
  startVideoLab: () => post<{ url: string; ok: boolean; installed: boolean }>("/api/video-lab/start"),
  toVideoLab: (id: string) => post<{ id: string; url: string }>(`/api/plans/${enc(id)}/video-lab`),

  ideas: () => req<Idea[]>("/api/ideas"),
  generate: (b: { count: number; topic?: string; funnel?: string; wild?: number; engine?: "local" | "claude" }) => post<Idea[] | { request: IdeaRequest }>("/api/ideas/generate", b),
  requests: () => req<IdeaRequest[]>("/api/ideas/requests"),
  cancelRequest: (id: string) => req(`/api/ideas/requests/${enc(id)}`, { method: "DELETE" }),
  vote: (id: string, v: 1 | -1 | 0) => post<Idea>(`/api/ideas/${enc(id)}/vote`, { v }),
  removeIdea: (id: string) => req(`/api/ideas/${enc(id)}`, { method: "DELETE" }),
  planIdea: (id: string, draw?: string, style?: string) => post<Plan>(`/api/ideas/${enc(id)}/plan`, { draw, style }),
  learnings: () => req<{ md: string }>("/api/learnings"),
  saveLearnings: (md: string) => req("/api/learnings", { method: "PUT", body: JSON.stringify({ md }) }),
  learn: () => post<{ md: string }>("/api/learnings"),

  inspo: () => req<Inspo[]>("/api/inspo"),
  addInspo: (urls: string, note: string) => post<Inspo[]>("/api/inspo", { urls, note }),
  uploadInspo: (file: File, note: string) =>
    fetch(`/api/inspo/upload?name=${enc(file.name)}&note=${enc(note)}`, { method: "POST", body: file }).then((r) => r.json() as Promise<Inspo>),
  patchInspo: (id: string, b: { liked?: boolean; note?: string }) => req<Inspo>(`/api/inspo/${enc(id)}`, { method: "PATCH", body: JSON.stringify(b) }),
  retryInspo: (id: string) => post(`/api/inspo/${enc(id)}/retry`),
  deleteInspo: (id: string) => req(`/api/inspo/${enc(id)}`, { method: "DELETE" }),
  ideasFromInspo: (id: string) => post<Idea[]>(`/api/inspo/${enc(id)}/ideas`),
};

/** Live updates: the server pings whenever plans/inspiration/memory change (UI, CLI or Claude). */
export const subscribe = (onChange: () => void, onStatus: (live: boolean) => void) => {
  const es = new EventSource("/api/events");
  es.addEventListener("change", onChange);
  es.onopen = () => onStatus(true);
  es.onerror = () => onStatus(false);
  return () => es.close();
};

export const frameUrl = (planId: string, file?: string) => (file ? `/frames/${enc(planId)}/${enc(file)}` : "");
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
