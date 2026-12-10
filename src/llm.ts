/**
 * Text + vision model. Free by default: Ollama on this Mac. Optional: Claude API (ANTHROPIC_API_KEY in .env).
 * Every call asks for JSON that matches a schema, so even small local models return usable data.
 *
 *   LLM_PROVIDER=auto|ollama|claude   (auto = Ollama if it's running, else Claude if a key is set)
 *   OLLAMA_MODEL=gemma4:e4b           (default: the best model you have pulled)
 *   CLAUDE_MODEL=claude-opus-5-5
 */
import Anthropic from "@anthropic-ai/sdk";
import "./store.ts";
import { t } from "../shared/i18n.ts";

const OLLAMA = process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434";
/** Preference order when OLLAMA_MODEL isn't set. Bigger = better ideas; all fit in 16 GB. */
const PREFERRED = ["gemma4:12b", "gemma4:12b-it-qat", "qwen3:14b", "gemma4:e4b", "qwen3:8b", "gemma4:e2b", "llama3.1:8b", "qwen2.5:7b"];

export type Schema = Record<string, unknown>;
export type AskOpts = {
  system: string;
  prompt: string;
  schema: Schema;
  images?: Buffer[]; // vision input (jpg/png)
  temperature?: number;
  label?: string;
};

let ollamaModels: { at: number; names: string[] } | null = null;
export const ollamaList = async (): Promise<string[]> => {
  if (ollamaModels && Date.now() - ollamaModels.at < 30_000) return ollamaModels.names;
  try {
    const r = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(1500) });
    const j = (await r.json()) as { models: { name: string }[] };
    ollamaModels = { at: Date.now(), names: j.models.map((m) => m.name) };
  } catch {
    ollamaModels = { at: Date.now(), names: [] };
  }
  return ollamaModels.names;
};

export const ollamaModel = async () => {
  const names = await ollamaList();
  if (process.env.OLLAMA_MODEL) return names.includes(process.env.OLLAMA_MODEL) ? process.env.OLLAMA_MODEL : null;
  return PREFERRED.find((m) => names.includes(m)) ?? names.find((n) => !/embed/.test(n)) ?? null;
};

const hasClaude = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
const CLAUDE_MODEL = () => process.env.CLAUDE_MODEL ?? "claude-opus-5-5";

/** Which engine will answer, for the status bar. */
export const llmStatus = async () => {
  const want = process.env.LLM_PROVIDER ?? "auto";
  const om = await ollamaModel();
  if (want === "claude" || (want === "auto" && !om && hasClaude()))
    return hasClaude() ? { provider: "claude", model: CLAUDE_MODEL(), ok: true } : { provider: "claude", model: CLAUDE_MODEL(), ok: false, hint: t("Add ANTHROPIC_API_KEY to .env") };
  return om
    ? { provider: "ollama", model: om, ok: true }
    : { provider: "ollama", model: null, ok: false, hint: t("Start Ollama and pull a model: ollama pull gemma4:12b") };
};

/** Pull the first {...} block out of a reply (small models sometimes wrap JSON in prose or fences). */
const parseJson = <T>(text: string): T => {
  try {
    return JSON.parse(text) as T;
  } catch {
    const s = text.indexOf("{");
    const e = text.lastIndexOf("}");
    if (s >= 0 && e > s) return JSON.parse(text.slice(s, e + 1)) as T;
    throw new Error(t("The model didn't return JSON: {text}", { text: text.slice(0, 200) }));
  }
};

const askOllama = async <T>(o: AskOpts, model: string): Promise<T> => {
  const r = await fetch(`${OLLAMA}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model,
      stream: false,
      think: false,
      format: o.schema,
      keep_alive: "10m",
      options: { temperature: o.temperature ?? 0.7, num_ctx: 16384 },
      messages: [
        { role: "system", content: o.system },
        { role: "user", content: o.prompt, ...(o.images?.length ? { images: o.images.map((b) => b.toString("base64")) } : {}) },
      ],
    }),
    signal: AbortSignal.timeout(10 * 60_000),
  });
  if (!r.ok) throw new Error(`Ollama ${r.status}: ${await r.text()}`);
  const j = (await r.json()) as { message: { content: string } };
  return parseJson<T>(j.message.content);
};

/** Structured outputs require every object to list all properties as required and forbid extras. */
const strictify = (s: unknown): unknown => {
  if (Array.isArray(s)) return s.map(strictify);
  if (!s || typeof s !== "object") return s;
  const o = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, strictify(v)])) as Record<string, unknown>;
  if (o.type === "object" && o.properties) {
    o.additionalProperties = false;
    o.required = Object.keys(o.properties as object);
  }
  return o;
};

let claude: Anthropic | null = null;
const askClaude = async <T>(o: AskOpts): Promise<T> => {
  claude ??= new Anthropic();
  const content: Anthropic.ContentBlockParam[] = [
    ...(o.images ?? []).map(
      (b): Anthropic.ImageBlockParam => ({ type: "image", source: { type: "base64", media_type: b[0] === 0x89 ? "image/png" : "image/jpeg", data: b.toString("base64") } }),
    ),
    { type: "text", text: o.prompt },
  ];
  const stream = claude.messages.stream({
    model: CLAUDE_MODEL(),
    max_tokens: 32000,
    system: o.system,
    messages: [{ role: "user", content }],
    output_config: { effort: "medium", format: { type: "json_schema", schema: strictify(o.schema) as Record<string, unknown> } },
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new Error(t("Claude refused the request"));
  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return parseJson<T>(text);
};

/** Ask the configured model for JSON matching `schema`. Retries once on bad JSON. */
export const ask = async <T>(o: AskOpts): Promise<{ data: T; engine: string; ms: number }> => {
  const st = await llmStatus();
  if (!st.ok) throw new Error(st.hint);
  const t0 = Date.now();
  const run = () => (st.provider === "claude" ? askClaude<T>(o) : askOllama<T>(o, st.model!));
  let data: T;
  try {
    data = await run();
  } catch (e) {
    if (!/JSON/.test(String(e))) throw e;
    data = await run();
  }
  return { data, engine: `${st.provider}:${st.model}`, ms: Date.now() - t0 };
};
