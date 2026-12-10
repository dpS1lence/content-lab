# Video Lab: conventions

Short-form video lab (9:16) for the brand of the active workspace (see the repo's `CLAUDE.md`: brand, language and brand rules come from `LAB_WORKSPACE`). Read the workspace's `brand/PLAYBOOK.md` (or this folder's default `brand/PLAYBOOK.md`) before making creative decisions.

## Rules
- **Never hard-code styling.** Colors, sizes, motion and safe zones come from `brand/tokens.ts` (colors and the brand line from the workspace's `brand/theme.json`; use `alpha(color.x, a)` for transparency, never a literal rgba); visuals come from `src/ds/` (direction "A · Glass"). Add a token or component rather than one-off styles.
- **One renderer.** Every video is `src/templates/Short.tsx`, driven by `projects/<id>/project.json` (schema: `src/lab/schema.ts`). Don't create per-video compositions.
- **Edits are data.** Cuts = `cut` decisions → `computeClips()` (`src/lab/edit.ts`); camera motion = auto-director (`src/lab/director.ts`); overlays = `overlays.*` on the output timeline.
- **Strategy first.** Every project has `strategy.funnel` (tofu/mofu/bofu) and a script framework (`src/lab/strategy.ts`). CTA must match the funnel stage.
- **Check before render:** `npm run edit -- check <id>` (retention score; aim for 85+).
- Text stays inside the safe zone (`safeZone` token); captions are burned in. Captions own their band (`zones` token, `useLayout().captionTop`); anything placed low (name cards, labels) uses `aboveCaptions` so it always clears them. Never hard-code a y position near the captions.
- Timeline frames come from `segmentFrames()` (start and end both rounded from the running timeline). Never use `from + round(length)`: it leaves 1-frame black gaps / doubled audio. Every render is scanned for black frames automatically; a warning in the monitor means fix before delivering.
- Footage lives in `<footage folder>/<id>/` (raw, work, exports; the folder is `footage` in workspace.json), never in git. `public/footage` symlinks to it and `public/brand` to the workspace's `brand/assets/` (both made on start).
- Phone footage often drops frames (variable frame rate → stutter). `ingest` conforms it to smooth 30 fps automatically (`conform()` in scripts/lib/store.ts); run `lab conform <id>` for older projects.
- iPhones film HDR by default: shown as-is it looks washed out and the captions look grey next to it. `ingest` converts it to standard color (`sdrChain()` in scripts/lib/store.ts, Apple's own tone mapping). Clips from different places: `lab match <id>` evens exposure and white balance on the speaker's skin (`scripts/lib/color.ts`, `--strength 0..1`).
- Sound from a separate phone or recorder: `lab mic <id> [recordings…]` finds which recording belongs to which clip and syncs it by sound (`scripts/sync.py`); `--off` goes back to the camera. Every enhanced recording gets the same voice: tone matched per octave to the house curve (`TONE_TARGET` in scripts/lib/voice.ts, measured by `scripts/tone.py` on the parts that are in the edit), leveled before the compressor, then leveled to the same loudness. Re-run `lab voice <id>` after the cut changes a lot. Close mics and good rooms: `--preset natural`. One source per video when possible; if a line has no recording, say so and let the user choose (A/B in the monitor).
- Check where the face is in the frame before placing anything (`director.focusY`, stickers, lower third); don't assume.
- ASR fixes: add mis-hearings to the workspace's `brand/vocabulary.json`.
- **Text in videos and the editor's data is i18n'd:** English source strings through `t()` from `brand/i18n.ts` (Bulgarian in `brand/i18n.bg.ts`); the monitor/timeline UI uses `dashboard/src/i18n.ts`. Never hard-code a user-facing string in one language.
- **Assets only from the library** (`<footage folder>/_library`, schema `src/lab/library.ts`), each with its license. Never use GIPHY/Tenor GIFs or popular songs (business accounts). Non-commercial licenses are blocked; CC BY assets need credits in the post caption.
- **B-roll = the user's own footage first** (product, app screens, real frames; `lab index` makes it searchable by meaning), stock only as a last resort. **Premium elements come from Higgsfield** (`lab element`, house looks in `brand/elements.ts`): objects that pop in beside the face, never whole generated scenes unless the user asks for one. One element style per video; the user picks the look (2-3 variants as a decision).
- **Editing engine:** footage gets voice enhancement on ingest and `lab analyze` (energy + face track); the director then runs the rhythm engine (`src/lab/rhythm.ts`) with face-tracked framing. Don't hand-place zooms or set `focusX/focusY` when a face track exists; leave element `x/y` unset so they auto-place clear of the face. Set `sound.payoffMs` when the payoff isn't the obvious result line.
- Sources: Pixabay API (video/image), Freesound API (CC0 sfx/music), Fluent 3D emoji (MIT), Noto animated emoji (CC BY). Pexels has no API key: pick clips in the browser pane, read the `video-files` URL from the page, download a handful, then `lab asset import --source pexels --url … --author …`. No bulk scraping.
- **Look before adding**: view thumbnails/previews first (tags lie: "payment" can be a cartoon). Imports auto-crop symmetric letterbox bars.
- Sound: event sounds fire only for roles the user picked (`project.sound.kit`); `brand/sound.ts` kit sounds are just the candidate pool. The speaker's audio plays from the footage's own video element (one element per segment) so lip sync can't drift in the Player. Music ducks under speech; exports are normalized to -14 LUFS.
- Keys live in the workspace's `.env` (or the repo's `.env`; both gitignored): PIXABAY_API_KEY, FREESOUND_API_KEY, GEMINI_API_KEY.

## Starting a video the user created in the monitor
The user creates videos with **＋ New video** on Labs' Videos tab (title, prompt, funnel, files), or with **Send to editing** on a plan, then opens a new chat and says something like "Work on video project 2026-11-…" (in a Bulgarian workspace: „Работи по видео проект 2026-11-…“). The monitor is shown inside Labs (http://localhost:4500, Videos tab → the video → Preview) via `?embed=1`; its UI language is the workspace's. Then:
1. `npm run edit -- start <id>` (from the repo root): prints `<workspace>/projects/<id>/brief.md` (their prompt) and every file in `<footage folder>/<id>/inbox/`, imports the videos/audio as footage (smoothing dropped frames), and transcribes them, logging to the monitor.
2. Read the brief and the transcript; look at images/docs in the inbox directly (Read tool). They're the user's material: use logos/photos as stickers or B-roll, follow docs.
3. If `GEMINI_API_KEY` is set, run `lab scout <id>`: Gemini watches the raw footage (best takes, moments to avoid, emphasis, B-roll and element ideas). Use it to plan the cut.
4. Make sure Labs is running (`npm run labs` from the repo root), then follow the Monitor protocol and "The user's picks" below. The user follows along there.
5. Before asking the user to approve a cut, run `lab review <id>`: Gemini watches the preview and leaves timestamped fixes as notes in the monitor. Fix them like the user's notes (`lab note <id> resolve <noteId>`), re-review until the hook scores 7+ and nothing "high" is left. With hook variants, `lab hooks <id>` ranks them before the TikTok test.
If they don't give an id, run `npm run edit -- list` and pick the newest project in status `idea`, confirming its title with them.

## The user's picks (never choose these yourself)
Always send these as decisions in the monitor, with previews, and wait for the answer:
- **Music:** 3–4 tracks (Pixabay Music: search in the browser pane, read each page's `cdn.pixabay.com/download/audio/…mp3` URL) + "No music", **as renders of the real video with each track** (`lab option-clip <id> 0 <len> muzika-x.mp4 --set 'music={…}'`, plus one without music), never as bare audio previews: the user can't judge a track on its own. Download and import only the candidates you render; set the bed audible (≈12–14 dB under the voice) so the versions actually differ.
- **Sound effects:** opt-in only. No sound plays unless the user picked it (`project.sound.kit[role]`; there is no house-kit fallback). For every role the video triggers (`usedRoles()`), offer 2–3 CC0 candidates + "No sound" **as short clips of the real video with that sound** (render with `renderProject(..., { preview: true, frameRange })`), never as isolated sound files: only the user can judge them, and only in context.
- **B-roll:** for every cutaway slot, your best pick + 2 alternatives with video previews (look at thumbnails first; no AI-generated, cartoon, green-screen or off-topic clips).
- **Ending:** style (`overlays.endCard.style`: app / overlay / loop) as rendered clips (`lab option-clip`), plus CTA wording (reuse the brand's wording from the workspace's `brand/context.md`).
- **Element look:** the style for the video (glass / clay / chrome / sticker / product) as 2-3 generated variants (`lab element … --count 3`, preview = `/footage/<thumb>`). Higgsfield costs credits: generate few, at medium quality while exploring.
- **Voice:** only when the recording is unusual (music in the room, a lav mic): `lab voice <id> --ask` puts an A/B in the monitor.
- Structure/opening and the hook visual (which element opens the video) when there's a real choice.
Use `lab option-still` / `lab option-clip` with `--set path=value` to render each option on the real video.

## On-screen text
Captions only. **The hook is visual, not text**: captions already carry the words, so a text hook card on top of them is clutter. Open with an element on screen from frame 1 (`overlays.elements` with `atMs: 0`, sized to clear the face; `lab check` scores it as the hook and the cover waits for it to land). Leave `overlays.hook` unset unless the user asks for a text hook. No title cards, quote cards or text callouts unless the user asks. Re-hooks come from structure, a snap zoom on a turning word (`director.emphasis`) and sound, not text.

## Monitor protocol (dashboard = the user's window into your work)
The user works in **Labs** (http://localhost:4500, the repo root). It embeds this dashboard (:4400 with `?embed=1`; opened on its own, :4400 forwards to Labs) as its **Videos** tab: the list of videos (`#/`), ＋ New video (`#/new`), and per video a Preview / Edit switch. **Preview** (`#/v/<id>`) is the monitor, read-only for the user except for picking options and leaving notes. **Edit** (`#/v/<id>/edit`, `dashboard/src/Timeline.tsx`) is the timeline: it lets the user rearrange the edit by hand: clips (reorder, trim, split), camera shots, graphics, sounds and music. Every change saves straight to project.json.

**What the user touched is locked; never undo it.** Clips: `cut.manual` (autocut refuses). Camera: `director.manual` (it replaces the engine's shots). Sounds: `sound.auto: false` + `sound.sfx` (these are then all the sounds). Music: `align: "none"` + `offsetMs`. Fix *around* their arrangement, or reset a track only if they ask. When they press **Hand to Claude** („Дай на Claude“ in Bulgarian), `lab answers` says a hand-off is waiting. `lab timeline <id>` prints their note, every change since the last hand-off and the tracks as they are now. Apply the note, preview, then `lab timeline <id> done`.

**You edit the timeline with the editor's own commands**, not by hand-editing project.json: `lab edit <id> '<op json | [ops]>' --label "short, in the workspace language"`. The ops are in `src/lab/ops.ts` (`clip.trim|move|split|delete|cut|add`, `shot.set|edge|split|delete`, `overlay.set|delete`, `element.add`, `endcard.set`, `sfx.set|delete|add`, `music.set` (offsetMs, volume, align, endMs: where the music stops, `null` = to the end), `track.auto`; times in ms on the output timeline, clip in/out in source ms). Clip ops ripple: graphics, sounds, manual shots and the payoff move with their footage (`--no-ripple` to keep them in place). Each `lab edit` is one step in the history the user sees in the editor, labelled Claude, and they can undo it (`lab undo|redo|history <id>`). While building a video:
- Narrate progress: CLI commands log automatically; add your own steps with `lab log <id> "…"` (`--kind done|warn`).
- Ask, don't guess, on taste calls (hook visual, B-roll choice, music, approve a cut): write a decision JSON and run `lab ask <id> file.json`. Give 2–4 options with previews (`/footage/...` URLs for library/exports, remote preview URLs for search results) and set `recommended`. Then tell the user in chat that a decision is waiting.
- Read answers + timestamped notes with `lab answers <id>`; apply them, then `lab note <id> resolve <noteId>`.
- After meaningful changes run `lab preview <id>` (half-res, ~15s) so the monitor shows a fresh render; the live Player updates by itself from project.json.

Everything you write for the monitor is in the workspace's language (decision questions, context, option labels/details, notes, `lab log` lines; `npm run workspace` shows it): the user reads it inside Labs, whose UI is in that language.

Decision JSON: `{ "id": "hook", "question": "…", "context": "…", "recommended": "a", "options": [{ "id": "a", "label": "…", "detail": "…", "preview": { "type": "video|image|audio|text", "url": "…", "poster": "…" } }] }` (an array asks several at once).

## Commands (from the repo root)
- `npm run labs`: Labs (planning :4500 + this editor :4400). `npm run editor`: only the monitor at http://localhost:4400
- `npm run edit -- preview|log|ask|answers|note|timeline` (monitor protocol) · `edit|undo|redo|history` (timeline editor commands)
- `npm run edit -- new|start|ingest|prep|autocut|script|check|render|status|list`
- `npm run edit -- kit` · `asset search|add|emoji|import|list`
- `npm run edit -- analyze|voice|beats|match|mic` (editing engine: energy + faces, voice, music beats, color match, external mic) · `review|scout|hooks|index` (Gemini) · `element` (Higgsfield)
- `npm run studio`: Remotion Studio (DesignSystem gallery + Short)
- `npm run typecheck`: planner, app and editor
