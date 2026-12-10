# Labs: conventions

Labs plans short-form videos before filming (idea → storyboard of 5-8 sketched shots → shoot day → script → results) and edits the footage afterwards with AI. One app at http://localhost:4500 with two tabs: **Ideas** (Inspiration · Ideas · Plans, all optional; this repo's `app/` + `src/`) and **Videos** (every video, ＋ New video, and per video **Preview** = the monitor and **Edit** = the timeline; the editor in `editor/`, its own server on :4400, embedded with `?embed=1`). A video doesn't have to start from a plan. Video work follows `editor/CLAUDE.md`.

## Workspaces: the brand lives outside the code
Everything brand-specific (the brand file, playbook, colors, logos, plans, ideas, inspiration, video projects, API keys, brand rules for Claude) lives in a **workspace** folder, picked with `LAB_WORKSPACE` in `.env` (default `./workspace`, created from `examples/workspace`). See `shared/workspace.ts`.
- `npm run workspace` shows which one is active: brand, **language**, data and footage folders.
- The workspace's own `CLAUDE.md` holds its brand rules; it's imported through the generated, gitignored `CLAUDE.local.md`. Follow it.
- **Never commit brand data, footage, keys, personal names or local paths to this repo.** `npm run check:private` scans for them; run it before every commit.
- Use only real features/prices/offers from the workspace's `brand/context.md`.

## Language
The workspace sets the language (`en` or `bg`) of the UI and of everything the AI writes (plans, ideas, breakdowns, logs, decisions in the monitor). The БГ / EN switch in the Labs header saves it to `workspace.json` and restarts both servers in it (`saveLanguage()` in `shared/workspace.ts`). Shot `visual` fields stay English for the image models.
- Code is English. User-facing strings are English source strings wrapped in `t()`; translations are dictionaries keyed by the English text:
  planner UI `app/src/i18n.ts` (+ `app/src/i18n/bg.*.ts`), Node messages `shared/i18n.ts` (+ `shared/i18n.bg.ts`, `shared/i18n.editor.bg.ts`), editor UI `editor/dashboard/src/i18n.ts` (+ `i18n/bg.*.ts`), text in videos and editor data `editor/brand/i18n.ts` (+ `i18n.bg.ts`).
- Prompts are English and say which language to write in (`LANG_NAME`); the brand comes from `config.brand` and the brand file, never hard-coded.

## Data (plain JSON in the workspace, edit freely; the app updates live)
- `plans/<id>/plan.json`: one video plan (schema `src/types.ts` → `Plan`). Sketches in `plans/<id>/frames/`.
- `inspiration/<id>/item.json`: saved TikTok/IG/YouTube refs with a breakdown. Media next to it.
- `memory/ideas.json` (generated ideas + votes), `memory/learnings.md` (what the engine has learned; read before every idea batch).
- `memory/instagram.json`: Instagram results (Videos → Results; `shared/instagram.ts`): the account, every post's numbers with a history, and which video each post is. Read-only on Instagram's side; the token is `INSTAGRAM_TOKEN` in the workspace's `.env`. The idea engine's "performance" memory uses these numbers, including Reels not made in Labs.
- `projects/<id>/`: editor projects (see `editor/CLAUDE.md`). Footage, work files and exports live in the workspace's footage folder.
- Never delete: the app moves things to `plans/.trash` / `inspiration/.trash`.

## Engine
- Text: Ollama locally (free; best pulled model, see `PREFERRED` in `src/llm.ts`) or Claude API if `ANTHROPIC_API_KEY` is set. Every call is schema-constrained JSON.
- Sketches: `src/images/` providers `sketch` (built-in stick figures), `pollinations` (free online), `mflux` (local Z-Image Turbo), `a1111` (Draw Things etc.), `fal` (cheap). One at a time through a queue.
- The image prompt is composed in code from the shot (`sketchPrompt()` in `src/knowledge.ts`), not by the LLM. Improve the shot's `visual` field to improve the sketch.

## When the user says "Work on content plan <id>" („Работи по контент план <id>“)
The local model makes rough plans; your job is to make them great.
1. `npm run plan -- show <id>` and read `<workspace>/plans/<id>/plan.json` + the workspace's `brand/context.md`.
2. Rewrite `plan.json` directly: sharper hook, concrete physical actions, real dialogue in the workspace language, shot sizes/moves that a phone crew can do, sensible `location`s (exact names from `locations`), durations that add up. Keep each shot's `id`, `frames` and `pick` when the picture doesn't change; give changed shots a new `visual` (English) and redraw them: `npm run plan -- draw <id> --shots s1,s2`.
3. Narrate with `npm run plan -- log "…" --kind done`. The user watches the plan update live at http://localhost:4500.
4. Better images: if you generate an image elsewhere (e.g. a connected image tool), attach it with `npm run plan -- frame <id> <shot# or id> <file>`.

## When the user says they clicked "Think up ideas" (Claude mode), or asks you for ideas
The Ideas tab has two engines: the local model, or **Claude in the chat** (you). In Claude mode the app files a request (`memory/requests.json`) and shows that it's waiting for Claude; the user then tells you in the chat.
1. `npm run plan -- claude-ideas`: prints the open request (count, topic, funnel, safe↔wild), all memory (learnings, performance, liked/disliked ideas, saved references, used titles), the brand file and the JSON shape.
2. Think properly. Write the ideas in the workspace language, for the workspace's brand, grounded in that memory (lean towards liked, away from disliked; cite evidence in `why`; real features only). Respect the count and the proven/experiment split.
3. Save them to a JSON file in your scratchpad and run `npm run plan -- add-ideas <file>`: they appear in the "New" stack live and the request closes.
4. In the chat, give a short summary (titles + one line each); the full ideas are in the app.
Votes: 👍/👎 moves an idea from the stack to the Liked / Disliked pile (changeable later); every vote feeds `memory/` and every 8 votes re-learn `memory/learnings.md`.
`npm run plan -- ideas --n 6 [--topic …]` still runs the local engine.

## Commands
- `npm run labs`: all of Labs (planning :4500 + editing :4400; open http://localhost:4500). `npm run lab` starts only planning; the Videos tab can start the editor on demand (`src/videolab.ts`).
- `npm run plan -- status|list|new|show|revise|draw|frame|ideas|vote|learn|inspo|stats|log` (see `scripts/cli.ts` header)
- `npm run edit -- <command>`: the editor CLI (see `editor/CLAUDE.md`)
- `npm run workspace -- show|new|use|link`
- `npm run setup` (yt-dlp, mlx-whisper, PySceneDetect, DeepFilterNet, a better text model) · `npm run setup -- images` (local image model) · `npm run doctor` (what's missing and how to fix it; run it when a tool or key seems to be missing)
- `npm run typecheck` · `npm run check:private`
