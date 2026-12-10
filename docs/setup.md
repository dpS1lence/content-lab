# Setting up Labs

The details behind the [README](../README.md): what you need, where your data lives, which AI does what, and every command.

## Install

**As a Claude Code plugin.** In Claude Code, run `/plugin install labs --marketplace dpS1lence/content-lab`, or run these two steps on older versions:

```text
/plugin marketplace add dpS1lence/content-lab
/plugin install labs@content-lab
```

Then say "set up Labs" (`/labs:setup`).
- Claude clones this repo (to `~/content-lab` by default), runs everything below, creates your workspace and starts the app.
- It remembers the folder in `~/.config/labs/home`. Set `LABS_HOME` to use another one.
- The plugin itself only holds four skills (`plugins/labs/skills/`: setup, ideas, profile, video). The app stays in the folder Claude cloned, so plugin updates never touch your data.

**By hand:**

```bash
npm install          # also creates ./workspace from the example brand on first run
npm run setup        # once: transcription, scene detection, noise removal, downloads, a local text model
npm run doctor       # what's ready, what's off, and the command to fix each
npm run labs         # → http://localhost:4500
```

Needs Node 22+, [Homebrew](https://brew.sh), [uv](https://docs.astral.sh/uv/) (`brew install uv`) and, for the free local text engine, [Ollama](https://ollama.com). `npm run setup` installs ffmpeg, mlx-whisper (captions), PySceneDetect, DeepFilterNet and yt-dlp. Face tracking needs Xcode's command line tools (`xcode-select --install`). macOS on Apple silicon is the main target.

### What you start with

A fresh clone has the whole app, an example brand (a fictional app called Planly) and a few emoji stickers. Your own material comes after:

- **Captions** work after `npm run setup`. The Whisper model (~1.6 GB) downloads on the first transcription.
- **The asset library starts empty**: music, sound effects, stock B-roll and stickers live in your footage folder (`<footage>/_library`), not in the repo. Fill it with free keys from [Pixabay](https://pixabay.com/api/docs/) and [Freesound](https://freesound.org/apiv2/apply) in your workspace's `.env`, then `npm run edit -- kit` (a set of CC0 sound effects) and `npm run edit -- asset search pixabay-video "…"`. Your own files go in with `npm run edit -- asset import <file> --type music|sfx|video|image|sticker`. Videos work without any of it: sound effects and music are only added when you pick them.
- **Optional extras**: `GEMINI_API_KEY` (Gemini watches your footage and reviews each cut) and the [Higgsfield](https://higgsfield.ai) CLI (`higgsfield auth login`; 3D elements, uses your credits).

`npm run doctor` lists all of this for your machine.

## The tabs in detail

Two tabs. **Ideas** is optional: use it when you want help deciding what to film. **Videos** is where every video lives.

**Ideas**
- **What works for you:** a profile learned from your own videos: every Labs video (what was actually said in the edit, its length) and every post with its numbers. Results are judged against *your* account's usual views (the median of your recent posts), so "2.3×" means the same for a small account and a big one. It lists your winning formats, what you can film (people, places, events), your voice, what fell flat and what to test, and every point links to the videos it rests on. It updates itself when new results come in. **Your notes** at the bottom are yours: rules the engine reads first and never rewrites.
- **New ideas:** pick how many, a topic if you like, and the mix on the **Remix ↔ Experiment** slider. A remix keeps what made one of your winners work and changes the angle; an experiment borrows a format from a saved reference. Each idea has a hook, a short list of shots you can film, and what it builds on. Claude in the chat writes the best ones; the local model works offline.
- **Make this video →** turns an idea into a video in the editor, with the idea as its brief. Once that video is posted, the idea shows how it did ("1.8× your usual"), and the profile learns from it. 👍 / 👎 are taste: they steer the next batch, results steer the profile.
- **Inspiration:** paste TikTok / Instagram / YouTube links or drop screen recordings. Each one is downloaded, transcribed and broken down: hook, format, structure, why it works, how to use it for your brand. Experiments borrow from these.

**Videos**
- All your videos as posters, filtered by All · In progress · Posted. **＋ New video**: title, what it's about, drop the footage. Then tell Claude "Work on video project &lt;id&gt;". An idea's **Make this video** does the same with the idea as the brief.
- Open a video and switch between **Preview** (the monitor: watch the live preview, answer Claude's questions about music, B-roll and endings as renders of your real video, leave timestamped notes) and **Edit** (the timeline: rearrange clips, camera shots, graphics, sounds and music yourself, then press **Hand to Claude**; Claude respects what you touched).
- **Posted:** a video counts as done once it has the link to its post: paste it on the video's page (Instagram, TikTok, YouTube…), or let Labs match it.
- **Results:** connect a Business or Creator Instagram account (the page walks you through getting a token from Meta; it's kept in the workspace's `.env`). Labs reads every post's views, watch time, likes, comments, shares and saves every 6 hours, links each post to its video, shows the numbers on the posters and video pages, and the Ideas tab learns from them. It only reads: it never posts.
- A badge on the tab counts the questions Claude is waiting on.

## Workspaces

Everything about *your* brand lives in a separate **workspace** folder: name, colors, logos, playbook, ideas, video projects and API keys. The repo stays brand-free, so you can keep your workspace private and still pull updates.

```
my-brand/
  workspace.json        name, language (en | bg), footage folder, brand line (name, url, tagline, CTA)
  CLAUDE.md             your brand rules for Claude (tone, claims, what never to say)
  .env                  your keys (Pixabay, Freesound, Gemini…)
  brand/
    context.md          who you are, audience, real features and prices. Every prompt reads it
    PLAYBOOK.md         optional: your own creative playbook (else editor/brand/PLAYBOOK.md)
    theme.json          colors, caption style, logo paths
    vocabulary.json     words transcription gets wrong, and their fixes
    assets/             logos, app screenshots, mockups
  inspiration/ memory/ projects/          made by the app (memory/profile.md: what works for you)
```

Footage (raw clips, renders, the asset library) lives in the workspace's footage folder, not in git.

```bash
npm run workspace                          # which workspace is active, its language and folders
npm run workspace -- new ~/my-brand --name "My Brand"
npm run workspace -- use ~/my-brand        # writes LAB_WORKSPACE to .env
```

Start from `examples/workspace` (a fictional studio app called Planly): edit `workspace.json`, `brand/context.md` and `brand/theme.json`, swap the logos in `brand/assets/`. Put the workspace in its own private git repo if you want history for your ideas and projects.

**Language:** the workspace's `language` sets the UI and everything the AI writes. Switch it with **БГ / EN** in the header. English and Bulgarian are built in; adding a language means one dictionary file per part (see `CLAUDE.md`).

## Models: free by default

| Job | Default (free, local) | Options |
|---|---|---|
| Ideas, your profile, breakdowns | Ollama, best model you've pulled | Claude in the chat (best) · Claude API: `ANTHROPIC_API_KEY` in `.env` |
| Transcription, breakdowns | yt-dlp + ffmpeg + mlx-whisper + the local vision model | Instagram usually needs `INSTA_COOKIES_BROWSER=chrome` |
| Editing | Remotion renderer, ffmpeg, rule-based director | Gemini (`GEMINI_API_KEY`) watches footage and reviews cuts · Higgsfield for 3D elements |

See `.env.example` for every setting.

## With Claude

Open this repo in [Claude Code](https://claude.com/claude-code) and say:

- **"Come up with the ideas from labs"** (after picking *Claude in the chat* on the Ideas tab and pressing *Come up with ideas*): Claude writes the batch from your profile, your results and your saved references.
- **"Update what works for me in labs"** (after *Learn again* with Claude in the chat): Claude reads your videos and results and rewrites your profile.
- **"Work on video project &lt;id&gt;"**: Claude edits the video and asks you the taste calls in the monitor.

The rules Claude follows are in `CLAUDE.md` and `editor/CLAUDE.md`; your workspace's `CLAUDE.md` is added on top.

With the plugin installed, the same works from any folder: `/labs:ideas`, `/labs:profile`, `/labs:video <id>` and `/labs:setup` find your Labs folder and read the same rules.

## Commands

```bash
npm run labs                 # ideas (:4500) + editor (:4400); open :4500
npm run setup                # install the local tools (safe to re-run)
npm run doctor               # what's ready on this machine and in the workspace
npm run plan                 # ideas CLI (lists commands): evidence, profile, learn, ideas, make, inspo…
npm run edit                 # editor CLI (lists commands): start, ingest, autocut, check, render…
npm run studio               # Remotion Studio (design system gallery)
npm run typecheck
npm run check:private        # run before every commit (see below)
```

## Keeping your data out of the repo

`npm run check:private` scans everything git would commit for your home path, git email, API keys, the active workspace's brand name and URL, media files and large files. Add your own words (people's names, client names) to `.private-words`, one per line; that file is gitignored too.

## Layout

| Path | What |
|---|---|
| `app/`, `scripts/server.ts` | the Ideas UI and its API (:4500) |
| `src/` | the idea engine: evidence (your videos + results), profile, ideas, inspiration, LLM |
| `editor/` | video editor: Remotion compositions (`src/`), monitor + timeline UI (`dashboard/`), CLI (`scripts/`), design tokens (`brand/`) |
| `shared/` | workspace loading and Node translations |
| `examples/workspace/` | the example brand |
| `docs/screenshots/` | the README's screenshots |
