# Labs

A local AI studio for short-form video (Reels, TikTok, YouTube Shorts). It covers the whole path:

1. **Plan** before you film: ideas, a storyboard of 5-8 sketched shots, the shoot day and the script.
2. **Edit** the footage afterwards with AI: auto-cut, captions, camera moves, motion graphics, sound and review.

It runs on your machine, uses free local models by default, and works best with [Claude](https://claude.com/claude-code) as the editor in the chat.

Everything about *your* brand lives in a separate **workspace** folder: name, colors, logos, playbook, plans, ideas, video projects and API keys. This repo stays brand-free, so you can keep your workspace private and still pull updates.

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

## The tabs

Two tabs. **Ideas** is optional: use it when you want help finding or planning a video. **Videos** is where every video lives.

**Ideas**
- **Inspiration:** paste TikTok / Instagram / YouTube links or drop screen recordings. Each one is downloaded, transcribed and broken down: hook, format, structure, why it works, how to use it for your brand.
- **Ideas:** generate ideas (topic, funnel stage, safe ↔ wild) with the local model or with Claude in the chat. 👍 / 👎 teaches the engine your taste, **Storyboard it →** turns one into a plan.
- **Plans:** describe a messy idea → **Make storyboard**. Frames appear as stick figures right away, then AI sketches replace them one by one. Click a frame to edit the shot, ↻ redraws it. "Change something…" re-plans with your note and keeps the sketches that didn't change. **Shoot day** has the filming order and checklists, **Script** is the table to read from, **Results** is where you type the numbers after posting.

**Videos**
- All your videos as posters, filtered by All · Waiting for you · In progress · Posted. **＋ New video**: title, what it's about, drop the footage. Then tell Claude "Work on video project &lt;id&gt;". A plan's **Send to editing** creates a video with the plan as its brief.
- Open a video and switch between **Preview** (the monitor: watch the live preview, answer Claude's questions about music, B-roll and endings as renders of your real video, leave timestamped notes) and **Edit** (the timeline: rearrange clips, camera shots, graphics, sounds and music yourself, then press **Hand to Claude**; Claude respects what you touched).
- **Posted:** a video counts as done once it has the link to its post: paste it on the video's page (Instagram, TikTok, YouTube…), or let Labs match it.
- **Results:** connect a Business or Creator Instagram account (the page walks you through getting a token from Meta; it's kept in the workspace's `.env`). Labs reads every post's views, watch time, likes, comments, shares and saves every 6 hours, links each post to its video, shows the numbers on the posters and video pages, and feeds them to the idea engine. It only reads: it never posts.
- A badge on the tab counts the questions Claude is waiting on.

## Workspaces

A workspace is a plain folder:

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
  plans/ inspiration/ memory/ projects/          made by the app
```

Footage (raw clips, renders, the asset library) lives in the workspace's footage folder, not in git.

```bash
npm run workspace                          # which workspace is active, its language and folders
npm run workspace -- new ~/my-brand --name "My Brand"
npm run workspace -- use ~/my-brand        # writes LAB_WORKSPACE to .env
```

Start from `examples/workspace` (a fictional studio app called Planly): edit `workspace.json`, `brand/context.md` and `brand/theme.json`, swap the logos in `brand/assets/`. Put the workspace in its own private git repo if you want history for your plans and projects.

**Language:** the workspace's `language` sets the UI and everything the AI writes. Switch it with **БГ / EN** in the header. English and Bulgarian are built in; adding a language means one dictionary file per part (see `CLAUDE.md`).

## Models: free by default

| Job | Default (free, local) | Options |
|---|---|---|
| Planning, ideas, breakdowns | Ollama, best model you've pulled | Claude API: `ANTHROPIC_API_KEY` in `.env` |
| Sketches | Pollinations (free online) or built-in stick figures | Local: `npm run setup -- images` (mflux + Z-Image Turbo) · Draw Things / A1111 · fal.ai (`FAL_KEY`) |
| Transcription, breakdowns | yt-dlp + ffmpeg + mlx-whisper + the local vision model | Instagram usually needs `INSTA_COOKIES_BROWSER=chrome` |
| Editing | Remotion renderer, ffmpeg, rule-based director | Gemini (`GEMINI_API_KEY`) watches footage and reviews cuts · Higgsfield for 3D elements |

See `.env.example` for every setting.

## With Claude

Open this repo in Claude Code and say:

- **"Work on content plan &lt;id&gt;"**: Claude rewrites the plan and redraws the changed frames while you watch.
- **"Write the ideas I asked for"** (after picking *Claude in the chat* on the Ideas tab): Claude writes the batch from your memory and brand file.
- **"Work on video project &lt;id&gt;"**: Claude edits the video and asks you the taste calls in the monitor.

The rules Claude follows are in `CLAUDE.md` and `editor/CLAUDE.md`; your workspace's `CLAUDE.md` is added on top.

## Commands

```bash
npm run labs                 # planning (:4500) + editor (:4400); open :4500
npm run setup                # install the local tools (safe to re-run) · setup -- images: local image model
npm run doctor               # what's ready on this machine and in the workspace
npm run plan                 # planner CLI (lists commands): new, show, draw, ideas, vote, inspo…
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
| `app/`, `scripts/server.ts` | planner UI and its API (:4500) |
| `src/` | planner engine: storyboard, ideas, memory, inspiration, image providers, LLM |
| `editor/` | video editor: Remotion compositions (`src/`), monitor + timeline UI (`dashboard/`), CLI (`scripts/`), design tokens (`brand/`) |
| `shared/` | workspace loading and Node translations |
| `examples/workspace/` | the example brand |

## License

[PolyForm Noncommercial 1.0.0](LICENSE): free for personal, research, education and other non-commercial use. Commercial use needs a separate license from the author.

The editor is built on [Remotion](https://www.remotion.dev), which has its own license: companies with more than 3 people need a Remotion company license. 3D emoji: [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT).
