---
name: video
description: Edit a video in Labs with AI. Imports and transcribes the footage, cuts it, then adds captions, camera moves, graphics, sound and music, and asks the creator the taste calls in the monitor. Use when the user says "work on video project <id>", asks to edit a Labs video, or created a video with "＋ New video" or "Make this video".
argument-hint: "<video project id>"
---

# Edit a Labs video

## Find Labs

```bash
for d in "$(git rev-parse --show-toplevel 2>/dev/null)" "$LABS_HOME" "$(cat ~/.config/labs/home 2>/dev/null)" ~/content-lab; do [ -n "$d" ] && grep -qs '"name": "content-lab"' "$d/package.json" && { echo "$d"; break; }; done
```

- **It prints nothing:** Labs isn't installed. Run the `setup` skill (`/labs:setup`) first.
- **It prints a folder:** run every command below from there (`cd "<folder>"`).

## Before you touch the video

Read three files in full, and follow them:

1. `<folder>/editor/CLAUDE.md`: the editor's rules. They cover:
   - starting a video;
   - the monitor protocol;
   - which choices belong to the user (music, B-roll, endings);
   - reviewing and rendering.
2. `<folder>/CLAUDE.md`: how Labs works and its language rules.
3. The active workspace's `CLAUDE.md`, the creator's brand rules. Run `npm run workspace` to find where the workspace is.

## Steps

1. Find the project.
   - **The user gave an id (`$ARGUMENTS`):** use it.
   - **No id:** run `npm run edit -- list` and take the newest project whose status is `idea`. Confirm its title with the user.
2. Make sure Labs is running (http://localhost:4500). If it isn't, start `npm run labs` in the background. The user follows along at Videos → the video → **Preview**.
3. Run `npm run edit -- start <id>`. Then work through the steps in `editor/CLAUDE.md` exactly as written there.

4. Save what you learn about their taste with `npm run edit -- rules add` (see "Learn from every video" in `editor/CLAUDE.md`), so the next video starts from it.

Never pick music, B-roll or the ending yourself. These are always the creator's choice, sent as decisions in the monitor.
