/**
 * Content strategy knowledge: funnel stages (TOFU/MOFU/BOFU), script frameworks,
 * hook formulas and the test-then-distribute workflow. Used by the schema defaults,
 * the retention check, the CLI (`lab script`) and the dashboard Strategy tab.
 * See brand/PLAYBOOK.md for the reasoning.
 */

import { t } from "../../brand/i18n";

export const FUNNELS = ["tofu", "mofu", "bofu"] as const;
export type Funnel = (typeof FUNNELS)[number];

/**
 * Guidance (name, goal, audience, kpis, cta, guide, summary) stays English: it feeds the CLI and the
 * LLM prompts. Text that can end up in a video or a script (end cards, idea titles, beat examples,
 * hook templates) goes through t().
 */
export const FUNNEL: Record<
  Funnel,
  { name: string; goal: string; audience: string; kpis: string[]; cta: string; endCard: { cta: string; headline?: string }; mix: number; ideas: string[] }
> = {
  tofu: {
    name: "TOFU · Top of funnel (reach)",
    goal: "Get discovered by people who don't know the brand yet. Entertain or teach; don't sell.",
    audience: "Your target customers: people who have the problem your product solves",
    kpis: ["views", "3-sec hold", "shares", "new followers"],
    cta: "Soft: follow for more / save this / comment your answer",
    endCard: { cta: t("Follow for more"), headline: t("New tips every week") },
    mix: 0.6,
    ideas: [
      t("5 mistakes every new business makes"),
      t("How many hours a week you lose to admin (the math will surprise you)"),
      t("Explained like you're five: what a subscription fee is"),
      t("Customers don't pay on time. Here's why."),
    ],
  },
  mofu: {
    name: "MOFU · Middle of funnel (trust)",
    goal: "Turn viewers into followers who trust you: how-tos, product demos, behind the scenes, customer stories.",
    audience: "People who already follow / have seen you; actively looking for a better way",
    kpis: ["saves", "profile visits", "follows", "avg. watch time"],
    cta: "Medium: comment a keyword for a guide/template (DM automation)",
    endCard: { cta: t("Comment “SCHEDULE”") },
    mix: 0.3,
    ideas: [
      t("How one customer saves hours every month with your product"),
      t("A weekly chore done in 30 seconds (screen recording)"),
      t("Template: a polite reminder about a late payment"),
    ],
  },
  bofu: {
    name: "BOFU · Bottom of funnel (convert)",
    goal: "Get demo bookings: testimonials, results, objections, pricing, offers.",
    audience: "Warm prospects comparing options; ready to decide",
    kpis: ["demo bookings", "DMs", "link clicks"],
    cta: "Hard: book a demo / comment DEMO / link in bio",
    endCard: { cta: t("Book a demo") },
    mix: 0.1,
    ideas: [
      t("Anna saved 80% of her time. Here's how."),
      t("“Is it too expensive?” We did the math."),
      t("Switching from spreadsheets to your product in one day"),
    ],
  },
};

export type Beat = { id: string; label: string; guide: string; example: string; seconds: number };
export type Framework = { id: string; name: string; color: string; bestFor: Funnel[]; summary: string; beats: Beat[] };

export const FRAMEWORKS: Framework[] = [
  {
    id: "results-first",
    name: "Results first (Pink)",
    color: "#f472b6",
    bestFor: ["mofu", "bofu"],
    summary: "Lead with the outcome, say what you did, promise the lesson, give steps A-B-C, give a reason to stay.",
    beats: [
      { id: "result", label: "Results first", guide: "The outcome in one sentence, with a number if possible.", example: t("This business gets 100% of its payments on time."), seconds: 3 },
      { id: "did", label: "What you did", guide: "The one change that caused it.", example: t("We stopped chasing customers in chat."), seconds: 3 },
      { id: "learn", label: "What they'll learn", guide: "Promise what the viewer gets by watching.", example: t("I'll show you exactly how, in 3 steps."), seconds: 2 },
      { id: "a", label: "Step A", guide: "First concrete step (show it on screen).", example: t("One: an automatic reminder 3 days before the due date."), seconds: 5 },
      { id: "b", label: "Step B", guide: "Second step.", example: t("Two: card payment straight from the message."), seconds: 5 },
      { id: "c", label: "Step C", guide: "Third step; the strongest one last.", example: t("Three: a report of who hasn't paid, in one click."), seconds: 5 },
      { id: "stay", label: "Stay (CTA)", guide: "Reason to follow/save/comment, matched to the funnel stage.", example: t("Save this video and comment “SCHEDULE” for the template."), seconds: 3 },
    ],
  },
  {
    id: "contrarian",
    name: "Common belief → better way (Blue)",
    color: "#60a5fa",
    bestFor: ["tofu", "mofu"],
    summary: "State what everyone believes, contradict it, give a reason to stay, explain why, then the better and the best way.",
    beats: [
      { id: "belief", label: "Common belief", guide: "What most of your audience thinks/does.", example: t("Everyone thinks a spreadsheet is enough for a small business."), seconds: 3 },
      { id: "contradict", label: "Contradict", guide: "Flip it, bluntly.", example: t("Wrong. Small businesses are the ones that lose the most to it."), seconds: 2 },
      { id: "stay", label: "Stay", guide: "Open loop: tease the best way at the end.", example: t("And the last way is the one the best use."), seconds: 2 },
      { id: "why", label: "Why", guide: "Why the belief fails (cost, time, mistakes).", example: t("Because every schedule change means 4 manual fixes."), seconds: 6 },
      { id: "better", label: "Better way", guide: "An improvement anyone can do today.", example: t("Better: one shared calendar for the whole team."), seconds: 5 },
      { id: "best", label: "Best way", guide: "The best way, where your product naturally fits.", example: t("Best: the schedule notifies customers by itself when it changes."), seconds: 6 },
    ],
  },
  {
    id: "rehook",
    name: "Re-hook → won't work unless (Yellow)",
    color: "#facc15",
    bestFor: ["tofu", "bofu"],
    summary: "Re-hook the viewer who's already watching, say why it won't work for them, unless…, give a reason to stay, then how.",
    beats: [
      { id: "rehook", label: "Rehook", guide: "Call out the viewer directly.", example: t("If you run a business and you're still reading this…"), seconds: 2 },
      { id: "watching", label: "Since you're watching", guide: "Name their situation precisely.", example: t("…you're afraid you're losing customers to the chaos."), seconds: 3 },
      { id: "wont", label: "Won't work", guide: "Why the usual fix fails.", example: t("Another group chat won't fix anything."), seconds: 4 },
      { id: "unless", label: "Unless", guide: "The condition that changes everything.", example: t("Unless your customers see everything in one place."), seconds: 4 },
      { id: "stay", label: "Stay", guide: "Reason to keep watching.", example: t("Here's what that looks like in practice."), seconds: 2 },
      { id: "how", label: "How", guide: "Show the how (screen recording / demo).", example: t("The customer opens the app: schedule, payment, status."), seconds: 8 },
    ],
  },
  {
    id: "speedrun",
    name: "N things in 60 seconds",
    color: "#a78bfa",
    bestFor: ["tofu"],
    summary: "A timed list with a ticking-clock feel; the best item last ('the last one got me…').",
    beats: [
      { id: "promise", label: "Promise + timer", guide: "Number + time limit + payoff tease.", example: t("5 automations for your business in 60 seconds. The last one saves 10 hours a month."), seconds: 4 },
      { id: "items", label: "Items 1…N-1", guide: "One line + one visual each; fast.", example: t("One: automatic reminders…"), seconds: 40 },
      { id: "best", label: "Best item last", guide: "The strongest one, delivered on the promise.", example: t("And the last one: payments collect themselves."), seconds: 8 },
      { id: "cta", label: "Keyword CTA", guide: "Comment keyword → DM with the resource.", example: t("Comment “LIST” and I'll send you the list."), seconds: 4 },
    ],
  },
];

/** `bg` is the fill-in template in the workspace language (the field name is kept for compatibility). */
export type HookFormula = { id: string; pattern: string; bg: string; funnel: Funnel[] };

/** Proven hook patterns. {x} = fill in. */
export const HOOKS: HookFormula[] = [
  { id: "everyone-but", pattern: "Everyone tells you X, but no one tells you Y", bg: t("Everyone tells you {x}, but no one tells you {y}."), funnel: ["tofu"] },
  { id: "come-clean", pattern: "Let's come clean about the reality of X", bg: t("Let me tell you the truth about {x}."), funnel: ["tofu", "mofu"] },
  { id: "credibility", pattern: "Credibility first: who I am / what I did", bg: t("We helped {n} businesses {result}. Here's what we learned."), funnel: ["mofu", "bofu"] },
  { id: "eli5", pattern: "Explaining X to a five-year-old", bg: t("{x}, explained like you're five."), funnel: ["tofu"] },
  { id: "beginning-to-realize", pattern: "People are beginning to realize that [weird statement]", bg: t("People are beginning to realize that {weird statement}."), funnel: ["tofu"] },
  { id: "is-it-possible", pattern: "Is it possible to [outcome] in [extremely short time]?", bg: t("Is it possible to {outcome} in {a very short time}?"), funnel: ["tofu", "mofu"] },
  { id: "n-in-60", pattern: "N [things] in 60 seconds, the last one…", bg: t("{n} {things} in 60 seconds. The last one {result}."), funnel: ["tofu"] },
  { id: "results-first", pattern: "Result with a number first", bg: t("This business {result with a number}. Here's how."), funnel: ["mofu", "bofu"] },
  { id: "callout", pattern: "If you [situation], watch this", bg: t("If you {situation}, watch this."), funnel: ["tofu", "bofu"] },
  { id: "stop", pattern: "Stop doing X", bg: t("Stop {x}."), funnel: ["tofu"] },
  { id: "mistake", pattern: "The #1 mistake X make", bg: t("The #1 mistake {type of} businesses make."), funnel: ["tofu"] },
];

/** Default script for a framework: one empty line per beat. */
export const emptyScript = (frameworkId: string) =>
  (FRAMEWORKS.find((f) => f.id === frameworkId)?.beats ?? []).map((b) => ({ beat: b.id, text: "" }));
