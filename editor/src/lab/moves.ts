/**
 * Every graphic Labs can put on a video, by name: what it does, when it earns its place and a working example.
 * Asking for "bars" gets the finished movement in the brand's own look, instead of a description each model
 * reads differently. `lab moves` prints the list, `lab moves <name> --try <id> --at <sec>` renders one on the real video.
 *
 * Keep it in step with the overlays in schema.ts: a new graphic gets its entry here. `item` is what goes into
 * overlays[kind] (atMs is added); `needs` = it can't be tried without something of the video's own.
 */
import { t } from "../../brand/i18n";
import type { OverlayKind } from "./ops";

export type Move = {
  name: string;
  group: "numbers" | "words" | "objects" | "scenes" | "camera";
  what: string;
  when: string;
  kind: OverlayKind;
  item: Record<string, unknown>;
  /** What the video must supply first; the example then shows the shape, not something to render as it is. */
  needs?: string;
};

export const MOVES: Move[] = [
  // Numbers
  { name: "counter", group: "numbers", kind: "graphics", what: "One big number counts up beside the speaker, lands with a bump and an underline draws itself.", when: "They say a number that matters: a result, a price, time saved.", item: { durationMs: 2600, kind: "counter", props: { to: 80, suffix: "%", label: "label" } } },
  { name: "bars", group: "numbers", kind: "graphics", what: "2-5 bars grow one after another, values counting along; `highlight` lights the one that wins.", when: "A comparison: before and after, us and them, this month and last.", item: { durationMs: 3200, kind: "bars", props: { title: "title", items: [{ label: "A", value: 10 }, { label: "B", value: 32, highlight: true }] } } },
  { name: "line", group: "numbers", kind: "graphics", what: "A line draws itself, a glowing dot and the value riding its tip.", when: "Something grew or fell over time.", item: { durationMs: 3400, kind: "line", props: { title: "title", points: [4, 6, 5, 9, 14, 22, 31], startLabel: "start", endLabel: "end" } } },
  // Words
  { name: "question", group: "words", kind: "graphics", what: "An Instagram-style question sticker pops in with the brand mark.", when: "Interviews: it replaces the interviewer's voice.", item: { durationMs: 2600, kind: "question", props: { question: "?" } } },
  { name: "text", group: "words", kind: "graphics", what: "Plain Instagram “Classic” text near the top.", when: "POV lines, when the creator asks for text.", item: { durationMs: 2500, kind: "text", props: { text: "POV:" } } },
  { name: "split", group: "words", kind: "graphics", what: "Full screen: two words fly in from both sides and lock together with a shine.", when: "Explaining a name made of two words.", item: { durationMs: 3000, kind: "split", props: { left: "CAFÉ", right: "LATTE", leftTag: t("French"), rightTag: t("Italian") } } },
  { name: "meaning", group: "words", kind: "graphics", what: "Full screen: a word, the meaning it doesn't have struck out, then the real one.", when: "Clearing up a word or a myth.", item: { durationMs: 3600, kind: "meaning", props: { word: "GIFT", wordTag: t("German"), no: { tag: t("English"), text: t("gift = present") }, yes: { tag: t("German"), text: t("Gift = poison") } } } },
  { name: "callout", group: "words", kind: "callouts", what: "A pulsing dot with a line to a short label.", when: "Pointing at something in the picture.", item: { durationMs: 2000, text: "label", x: 0.32, y: 0.42, side: "right" } },
  { name: "name-card", group: "words", kind: "lowerThirds", what: "A name and role slide in low, above the captions.", when: "The first time a guest speaks.", item: { durationMs: 2500, name: t("Anna"), role: t("business owner") } },
  { name: "text-behind", group: "words", kind: "inScene", needs: "a people matte of the clip (footageId, srcInMs, matte)", what: "Extruded 3D word standing behind the people.", when: "Wide shots with clear background around the people; never tight close-ups.", item: { durationMs: 2500, kind: "text", text: "WORD", finish: "brand", anim: "rise", footageId: "cam", srcInMs: 0, matte: "", x: 0.5, y: 0.25, size: 300 } },
  // Objects
  { name: "element", group: "objects", kind: "elements", needs: "a library asset (lab element / lab asset)", what: "A 3D object, logo or product shot springs in beside the face and floats. anim: pop, rise, slide, drop, spin, emerge (from behind the person).", when: "The hook on frame 1, or the thing they just named.", item: { durationMs: 1800, asset: "<library id>", size: 400, anim: "pop" } },
  { name: "logos", group: "objects", kind: "graphics", needs: "logos in the library", what: "Logos pop in around the speaker and can shake or leave on a word.", when: "Listing the tools or brands being replaced or compared.", item: { durationMs: 3000, kind: "logos", props: { items: [{ asset: "<library id>", x: 0.2, y: 0.4, at: 0 }] } } },
  { name: "sticker", group: "objects", kind: "stickers", what: "An emoji or 3D sticker pops in.", when: "A small beat of humor or emphasis.", item: { durationMs: 1500, src: "🏆", x: 0.76, y: 0.3, size: 220 } },
  { name: "place", group: "objects", kind: "graphics", what: "A map pin drops and a label with the place unrolls from it.", when: "Saying where this is.", item: { durationMs: 2600, kind: "location", props: { place: t("Community Center"), city: t("Your city") } } },
  // Scenes
  { name: "route", group: "scenes", kind: "graphics", what: "Full screen: Europe in 3D with glowing flight arcs from home to other cities.", when: "Going abroad, shipping, a journey.", item: { durationMs: 3600, kind: "route", props: {} } },
  { name: "devices", group: "scenes", kind: "devices", what: "The app on laptop, tablet and phone with the speaker in a circle.", when: "“On every device”: keep it inside one clip.", item: { durationMs: 3200, syncMs: 1200 } },
  { name: "blooper", group: "scenes", kind: "graphics", what: "The picture freezes, a red tape label slams across and the music stops.", when: "A mistake or a joke worth stopping for.", item: { durationMs: 1200, kind: "blooper", props: { label: "BLOOPER" } } },
  // Camera
  { name: "zoom", group: "camera", kind: "zooms", what: "An eased zoom to a point; `track` keyframes follow something that moves; easeInMs 0 snaps.", when: "A detail to look at, by hand. Emphasis words already zoom on their own.", item: { durationMs: 2000, scale: 1.3, x: 0.5, y: 0.35 } },
];

export const findMove = (name: string) => MOVES.find((m) => m.name === name.toLowerCase());
