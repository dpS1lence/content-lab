/**
 * House looks for generated elements (`lab element`). Each style is a prompt suffix that keeps every
 * generated object on-brand: the theme palette (brand/tokens.ts), soft studio light, one object, transparent
 * background, room for the float/tilt animation. Pick the look per video with the user (a decision with
 * 2-3 variants); then stay in one style for the whole video.
 */
import { color } from "./tokens";

const palette = `brand palette: main color ${color.primary}, lighter ${color.primaryLight}, soft tint ${color.lilac}, deep accent ${color.indigo}, accents of white and a little ${color.azure}`;
const isolate = "single object, centered, fully in frame with generous margin, no text, no letters, no watermark, no shadow on the ground, isolated on a transparent background";

export const ELEMENT_STYLES = {
  glass: `premium 3D glassmorphism icon, frosted translucent glass with soft inner glow and crisp specular highlights, subtle iridescence, ${palette}, soft diffuse studio lighting, Apple-keynote quality render, ${isolate}`,
  clay: `soft 3D clay render, rounded friendly shapes, matte pastel surfaces with gentle subsurface scattering, ${palette}, soft global illumination, playful but premium, ${isolate}`,
  chrome: `glossy 3D render, polished chrome and anodized metal in the main brand color, sharp reflections, high-end product-visualization lighting, ${palette}, ${isolate}`,
  sticker: `die-cut sticker illustration, bold clean vector shapes, thick white outline, flat colors with one soft highlight, ${palette}, ${isolate}`,
  product: `photorealistic product hero shot, studio lighting with soft rim light, subtle reflection, crisp detail, ${palette} accents, ${isolate}`,
} as const;
export type ElementStyle = keyof typeof ELEMENT_STYLES;

/** Default image model for elements (transparent backgrounds + reference images). */
export const ELEMENT_MODEL = "gpt_image_2_6";
