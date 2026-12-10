/** Plan → text: the brief for the Video Lab, a shot list to paste anywhere, and the hand-off to Claude. */
import { shootOrder } from "./storyboard.ts";
import type { Plan } from "./types.ts";
import { startVideoLab, VIDEO_LAB_URL } from "./videolab.ts";
import { t } from "../shared/i18n.ts";
import { LANG } from "../shared/workspace.ts";

export const planMarkdown = (p: Plan) => {
  const sec = (n: number) => `${n.toFixed(n % 1 ? 1 : 0)} s`;
  let at = 0;
  const shots = p.shots
    .map((s, i) => {
      const from = at;
      at += s.seconds;
      return `${i + 1}. **${s.beat}** (${sec(from)}–${sec(at)}) · ${s.size} · ${s.angle} · ${s.move} · ${s.lens} · @${s.location}
   - ${t("Action")}: ${s.action}${s.dialogue ? `\n   - ${t("Line")}: “${s.dialogue}”` : ""}${s.onScreenText ? `\n   - ${t("On-screen text")}: ${s.onScreenText}` : ""}${s.sound ? `\n   - ${t("Sound")}: ${s.sound}` : ""}${s.direction ? `\n   - ${t("Direction")}: ${s.direction}` : ""}`;
    })
    .join("\n");
  const order = shootOrder(p)
    .map((g) => `- **${g.location}**: ${t("shots")} ${g.shots.map((x) => x.n).join(", ")}`)
    .join("\n");
  return `# ${p.title}

${p.logline}

- ${t("Funnel")}: ${p.funnel.toUpperCase()} · ${t("Length")}: ~${p.lengthS} s · ${t("Style")}: ${p.style}
- ${t("Hook")} (0–2 s): ${p.hook}
${p.attention.length ? `- ${t("Attention grabbers")}: ${p.attention.join("; ")}\n` : ""}
## ${t("Shots")}
${shots}

## ${t("Shooting order")}
${order}

## ${t("Cast")}
${p.cast.map((c) => `- ${c.name}: ${c.role} (${t("wardrobe")}: ${c.wardrobe})`).join("\n") || "-"}

## ${t("Props")}
${p.props.map((x) => `- ${x}`).join("\n") || "-"}

## ${t("Gear")}
${p.gear.map((x) => `- ${x}`).join("\n") || "-"}

## ${t("Risks")}
${p.risks.map((x) => `- ${x}`).join("\n") || "-"}

## ${t("Caption")}
${p.caption}
${p.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")}
`;
};

/** Create a project in the Video Lab (it must be running) with this plan as the brief. */
export const sendToVideoLab = async (p: Plan) => {
  const url = VIDEO_LAB_URL;
  await startVideoLab().catch(() => {});
  const r = await fetch(`${url}/api/projects`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: p.title, prompt: `${t("Planned in Labs (plans/{id}).", { id: p.id })}\n\n${planMarkdown(p)}`, funnel: p.funnel, language: LANG }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!r) throw new Error(t("The editor isn't answering. Open the Edit tab and start it from there."));
  const j = (await r.json()) as { id?: string; error?: string };
  if (!r.ok || !j.id) throw new Error(j.error ?? t("The editor refused the project"));
  return { id: j.id, url };
};
