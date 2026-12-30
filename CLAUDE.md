# Labs: conventions

Labs helps a creator decide what to film and then edits the footage with AI. It learns what works for *this* creator from their own videos and results (idea → video → results → a better profile → better ideas). One app at http://localhost:4500 with two tabs: **Ideas** (what works for you · new ideas · Inspiration, all optional; this repo's `app/` + `src/`) and **Videos** (every video, ＋ New video, and per video **Preview** = the monitor and **Edit** = the timeline; the editor in `editor/`, its own server on :4400, embedded with `?embed=1`). A video doesn't have to start from an idea. Video work follows `editor/CLAUDE.md`.

## Workspaces: the brand lives outside the code
Everything brand-specific (the brand file, playbook, colors, logos, ideas, the creator profile, inspiration, video projects, API keys, brand rules for Claude) lives in a **workspace** folder, picked with `LAB_WORKSPACE` in `.env` (default `./workspace`, created from `examples/workspace`). See `shared/workspace.ts`.
- `npm run workspace` shows which one is active: brand, **language**, data and footage folders.
- The workspace's own `CLAUDE.md` holds its brand rules; it's imported through the generated, gitignored `CLAUDE.local.md`. Follow it.
- **Never commit brand data, footage, keys, personal names or local paths to this repo.** `npm run check:private` scans for them; run it before every commit.
- Use only real features/prices/offers from the workspace's `brand/context.md`.

## Language
The workspace sets the language (`en` or `bg`) of the UI and of everything the AI writes (the profile, ideas, breakdowns, logs, decisions in the monitor). The БГ / EN switch in the Labs header saves it to `workspace.json` and restarts both servers in it (`saveLanguage()` in `shared/workspace.ts`).
- Code is English. User-facing strings are English source strings wrapped in `t()`; translations are dictionaries keyed by the English text:
  planner UI `app/src/i18n.ts` (+ `app/src/i18n/bg.*.ts`), Node messages `shared/i18n.ts` (+ `shared/i18n.bg.ts`, `shared/i18n.editor.bg.ts`), editor UI `editor/dashboard/src/i18n.ts` (+ `i18n/bg.*.ts`), text in videos and editor data `editor/brand/i18n.ts` (+ `i18n.bg.ts`).
- Prompts are English and say which language to write in (`LANG_NAME`); the brand comes from `config.brand` and the brand file, never hard-coded.

## macOS, Windows, Linux
Labs runs on all three. Everything that differs lives in `shared/platform.ts` (tool lookup with `findTool()`/`tool()`, `spawnNpm()`, `killTree()`, folder links that are junctions on Windows, `toRel()`) and two engines with one output each:
- **Captions:** `shared/transcribe.ts`: mlx-whisper on Apple silicon (the fast path), faster-whisper elsewhere (`editor/scripts/transcribe.py` through uv; CUDA if it works, else CPU). Both write mlx-whisper's JSON.
- **Vision** (face track, subject cut-out, people matte): `visionTool()` in `editor/scripts/lib/analyze.ts`: Apple Vision (`scripts/face/*.swift`) on a Mac, `scripts/face/vision.py` (MediaPipe, rembg) elsewhere or without Xcode's tools. Same output.
Rules: start tools through `tool()`/`findTool()` or by bare name, never a hard-coded `/opt/homebrew` or `~/.local/bin` path; never spawn `npm` directly (use `spawnNpm`); paths stored in JSON go through `toRel()`/`footageRel()` (always "/"); no shell scripts (setup is `scripts/setup.ts`); Python runs through `uv run --python 3.12 --with …`. `LAB_PLATFORM=linux|win32` runs the other systems' code paths on a Mac, `LAB_TRANSCRIBER=faster` the other captions engine. Windows hasn't been run on a real machine yet.

## Data (plain JSON in the workspace, edit freely; the app updates live)
- `inspiration/<id>/item.json`: saved TikTok/IG/YouTube refs with a breakdown. Media next to it.
- `memory/ideas.json`: generated ideas, votes, and `videoId` once an idea became a video (schema `src/types.ts` → `Idea`).
- `memory/profile.md`: **what works for this creator**, learned from the evidence (`src/profile.ts`). Sections: Works · Your formats · What you can film · Your voice · Doesn’t work · Test next, each point citing evidence as `[video:<id>]` / `[post:<igid>]` / `[<inspiration id>]`. The last section, **Your notes**, is the creator's own: never rewrite it (`writeProfile()` keeps it). Rebuilt automatically when new results come in (`autoProfile()`).
- `memory/editing.md`: **how this creator likes videos edited** (Always · You like · Avoid), learned from their picks and notes, each citing its video. Written with `npm run edit -- rules add`, read before every edit; theirs to change (see `editor/CLAUDE.md`, "Learn from every video").
- `memory/instagram.json`: Instagram results (Videos → Results; `shared/instagram.ts`): the account, every post's numbers with a history, and which video each post is. Read-only on Instagram's side; the token is `INSTAGRAM_TOKEN` in the workspace's `.env`. It's half of the evidence, including Reels not made in Labs.
- `memory/requests.json`: open requests for Claude in the chat (`kind`: `ideas` or `profile`).
- `projects/<id>/`: editor projects (see `editor/CLAUDE.md`). Footage, work files and exports live in the workspace's footage folder.
- Never delete: the app moves things to `inspiration/.trash` / `projects/.trash`. An old workspace may still have a `plans/` folder; leave it alone.

## The idea engine
- **Evidence** (`src/evidence.ts`): every Labs video (title, brief, the words actually said in the finished edit, the hook = its first ~3.5 s, length, format) merged with its Instagram post, plus posts not made in Labs. Each result is judged against the account's own **baseline**: the median views of posts older than 3 days from the last ~6 months. `x` = views ÷ baseline; winner ≥ 1.5×, flop < 0.67×, "early" under 3 days. `npm run plan -- evidence` prints it.
- **Profile** (`src/profile.ts`): written from the evidence by the local model, the Claude API or you; cites evidence for every point. Taste (👍/👎) does not change it; results do.
- **Ideas** (`src/ideas.ts`): read the profile, winners, flops, references and taste. A **remix** (`bet: "proven"`) keeps what made a named winner work and changes the angle; an **experiment** borrows a format from a saved reference. Each has a hook, 3-6 filmable `shots`, and `basis` (the evidence refs it builds on). "Make this video" (`makeVideo()`) creates an editor project with the idea as the brief; once that video is posted, the idea shows its result.
- Text: Ollama locally (free; best pulled model, see `PREFERRED` in `src/llm.ts`), Claude API if `ANTHROPIC_API_KEY` is set, or Claude in the chat (best). Every model call is schema-constrained JSON.
- Everything is generic: no brand, person or platform-specific rule in code. What's true for this creator lives in their workspace.

## When the user asks you to update what works for them („Обнови какво работи при мен“), or clicked "Learn again" in Claude mode
1. `npm run plan -- claude-profile`: prints the evidence (each video's words, hook and result), saved references, the current profile with the creator's notes, the brand file and the JSON shape.
2. Read it properly. Find the patterns that separate winners from flops *for this account* (format, hook, who's on camera, length, topic, tone), not generic advice. Every point cites the refs it rests on; say what's thin ("one video so far"). "What you can film" lists the real people, places, events and props seen in the videos. "Test next" is concrete.
3. Save `{works, formats, canFilm, voice, avoid, test}` (arrays of strings, in the workspace language) to a JSON file in your scratchpad and run `npm run plan -- set-profile <file>`. It keeps "Your notes" and closes the request.
4. In the chat: 3-5 lines on what you found.

## When the user says they clicked "Come up with ideas" (Claude mode), or asks you for ideas
The Ideas tab has two engines: the local model, or **Claude in the chat** (you). In Claude mode the app files a request (`memory/requests.json`) and shows that it's waiting for Claude; the user then tells you in the chat.
1. `npm run plan -- claude-ideas`: prints the open request (count, topic, funnel, remix↔experiment), the profile (with the creator's notes, which come first), winners, flops, references, liked/disliked ideas, used titles, the brand file and the JSON shape.
2. Think properly. Write the ideas in the workspace language, for the workspace's brand. Remixes name the winner they build on in `basis` and say in `why` what they keep and what they change; experiments name the reference. Only things this creator can film (see "What you can film" and their notes); real features only. Respect the count and the remix/experiment split.
3. Save them to a JSON file in your scratchpad and run `npm run plan -- add-ideas <file>`: they appear in the "New" stack live and the request closes.
4. In the chat, give a short summary (titles + one line each); the full ideas are in the app.
Votes: 👍/👎 moves an idea to the Liked / Disliked pile (changeable later) and steers the next batch. `npm run plan -- ideas --n 6 [--topic …]` runs the local engine.

## The Claude Code plugin
`plugins/labs/` is a Claude Code plugin (marketplace: `.claude-plugin/marketplace.json`, name `content-lab`) with four skills: `setup`, `ideas`, `profile`, `video`. They find the Labs folder (`LABS_HOME`, `~/.config/labs/home`, `~/content-lab`) and repeat the two procedures above plus `editor/CLAUDE.md`'s start, so keep them in step when those change, bump `version` in `plugins/labs/.claude-plugin/plugin.json` (users only get a new version when it changes), and check with `claude plugin validate .`.

## Commands
- `npm run labs`: all of Labs (ideas :4500 + editing :4400; open http://localhost:4500). `npm run lab` starts only the Ideas half; the Videos tab can start the editor on demand (`src/videolab.ts`).
- `npm run plan -- status|evidence|profile|learn|claude-profile|set-profile|ideas|claude-ideas|add-ideas|vote|make|inspo|log` (see `scripts/cli.ts` header)
- `npm run edit -- <command>`: the editor CLI (see `editor/CLAUDE.md`)
- `npm run workspace -- show|new|use|link`
- `npm run setup` (ffmpeg, uv, yt-dlp, Whisper, PySceneDetect, DeepFilterNet, face tracking, Ollama + a better text model; `--no-ollama` skips the last) · `npm run doctor` (what's missing and how to fix it; run it when a tool or key seems to be missing)
- `npm run typecheck` · `npm run check:private`
