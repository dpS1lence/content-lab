import type { Project, ShortProps, Word } from "../lab/schema";
import { Project as ProjectSchema } from "../lab/schema";
import words from "./demo-words.json";
import { t } from "../../brand/i18n";

/** Default props for the Short composition in Studio (footage in _demo/ under the footage root). */
export const demoProject: Project = ProjectSchema.parse({
  id: "_demo",
  title: "Demo",
  created: "2026-11-05T00:00:00.000Z",
  updated: "2026-11-05T00:00:00.000Z",
  footage: [{ id: "clip", file: "_demo/clip.mp4", kind: "camera", durationMs: 9987, width: 1080, height: 1920, fps: 30 }],
  overlays: {
    hook: { eyebrow: t("Small business tip"), text: t("Stop losing hours in Excel") },
    lowerThirds: [{ atMs: 3000, durationMs: 2500, name: t("Anna"), role: t("business owner") }],
    stickers: [{ atMs: 6000, durationMs: 1800, src: "🏆", x: 0.78, y: 0.32, size: 220 }],
  },
  director: { emphasis: ["remotion"] },
});

export const demoProps: ShortProps = {
  project: demoProject,
  transcripts: { clip: words as Word[] },
  format: "vertical",
};
