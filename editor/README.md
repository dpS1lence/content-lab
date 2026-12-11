# Video Lab (the editing half of Labs)

Make on-brand Shorts (Reels, TikTok, YouTube Shorts) from raw footage: strategy → script → film → auto-edit → review → render → test → publish.

```bash
npm run labs         # from the repo root: Labs → http://localhost:4500 (its Videos tab)
npm run editor       # only the editor's monitor → http://localhost:4400
```

## How it works

On the **Videos** tab click **＋ New video**, give it a title and a prompt, and drop in the footage plus any logos, photos, documents or music. Then open a new chat with Claude and send the line it shows you ("Work on video project …"). Claude does the work (script, cuts, B-roll, sound, renders) and you follow along in the **monitor**:

- **Live preview:** updates as Claude edits the project.
- **Your turn:** when there's a taste call (hook, B-roll, music, approving the cut), Claude asks here. You click an option and can add a note.
- **Notes:** pause the preview anywhere and leave a timestamped note. Claude fixes it and marks it ✓.
- **Renders:** the latest preview and the final files, ready to download.
- **What Claude is doing:** a live activity feed.

## CLI (what Claude uses)

```bash
npm run edit -- new "Title" --funnel tofu --framework contrarian --hook "A spreadsheet is not a booking system."
npm run edit -- ingest <id> ~/Desktop/cam.mp4 [--kind camera|screen|broll|audio]
npm run edit -- prep <id>          # transcript (the project's language, word timestamps), scenes, posters
npm run edit -- autocut <id>       # remove silences + filler words
npm run edit -- script <id>        # teleprompter
npm run edit -- check <id>         # retention score
npm run edit -- render <id> --format all --variants --cover
```

## Assets (library at `<footage folder>/_library`)

Claude searches Pixabay (B-roll, images), Freesound (CC0 sound effects and music), Fluent 3D emoji and Noto animated emoji, and adds them with their license. Pexels clips are picked in the browser and imported:

```bash
npm run edit -- kit                                   # (re)build the sound kit
npm run edit -- asset search pixabay-video "yoga class"
npm run edit -- asset add pixabay-video 202987 --as broll-payment
npm run edit -- asset emoji fluent "Trophy" --as sticker-trophy
npm run edit -- asset import ~/Downloads/clip.mp4 --type video --source pexels --url <page> --author "<name>"
```

## The editing engine

| Piece | What it does | Command |
|---|---|---|
| **Voice** | Phone audio → produced voice: denoise, de-mud, presence, de-ess, compression, expander. Lip sync is verified and corrected automatically. With DeepFilterNet installed (`~/.local/bin/deep-filter`, v0.5.6) its neural denoiser replaces ffmpeg's; strength via `LAB_DEEPFILTER_ATTEN` (dB, default 30). | runs on ingest · `lab voice <id> [--preset broadcast\|natural\|off] [--ask]` |
| **Face tracking** | Apple Vision tracks the face (and blinks) in every clip; each shot is framed and zoomed on the face, overlays auto-place clear of it, and no cut lands on a blink. | `lab analyze <id>` |
| **Rhythm engine** | Shot lengths follow the speech energy (loud = fast cuts, calm = longer), punchlines are held, framing has 3 levels picked by intensity, emphasis words are detected from loudness peaks, and cuts snap to the music beat. | `director.engine: "rhythm"` (default) |
| **Sound design** | The payoff is detected (or set in `sound.payoffMs`): a riser builds into it, the music drops out for half a second, then a bass hit lands as it slams back. `music.align: "payoff"` shifts the track so its drop hits the payoff. | `lab beats <assetId>` |
| **Gemini** | Watches the cut and the footage: `review` (predicted retention + timestamped fixes as notes in the monitor), `scout` (best takes, bad moments, B-roll/element ideas), `hooks` (ranks hook variants), `index` (describes your own B-roll). Needs `GEMINI_API_KEY` in the workspace's `.env`; uses the cheapest Flash-Lite model at low media resolution (override with `LAB_GEMINI_MODEL`). | `lab review\|scout\|hooks\|index` |
| **Elements** | Premium objects generated with Higgsfield (glass / clay / chrome / sticker / product looks in the brand palette) on a transparent background, popping in beside the face with spring, float and 3D tilt. Your own footage stays the picture. | `lab element "<what>" --style glass` |

Per video: a music bed (auto-ducked under speech), B-roll cutaways, extra sound effects and library stickers. The kit sounds play automatically on whips, stickers, callouts, lower thirds, title cards, the hook and the end card. Every export is normalized to -14 LUFS.

## Layout

| Path | What |
|---|---|
| `brand/` | tokens (colors come from the workspace's `brand/theme.json`), fonts, the default PLAYBOOK, i18n for text in videos |
| `src/ds/` | design-system components (Glass) + motion kit |
| `src/lab/` | schema, timeline, auto-director + rhythm engine, face framing, music/payoff, auto-cut, retention check, strategy data |
| `<workspace>/projects/<id>/` | project.json, transcripts, analysis (energy + face track), Gemini reports, review.json (decisions, notes, activity) |
| `brand/elements.ts` | house looks for generated elements |
| `src/templates/Short.tsx` | the one renderer |
| `<footage folder>/<id>/` | raw footage, work files, exports (never in git; set `footage` in workspace.json) |
| `dashboard/` + `scripts/server.ts` | the monitor (live preview, decisions, notes, renders) |
| `scripts/lab.ts` | CLI |

Tools: ffmpeg, Whisper `large-v3-turbo` (mlx-whisper on Apple silicon, faster-whisper on Windows/Linux), PySceneDetect (via `uv tool`), DeepFilterNet, Remotion 4, Apple Vision on a Mac (face tracker, subject cut-out, people matte; compiled with `swiftc` on first use) or MediaPipe and rembg elsewhere (`scripts/face/vision.py` through `uv`), librosa (beats, run through `uv`), Gemini API, Higgsfield CLI (`higgsfield auth login`).
