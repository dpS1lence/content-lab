---
name: profile
description: Update "what works for you" in Labs, the creator's profile learned from their own videos and results (winners vs flops, formats, what they can film, voice, what to test next). Use when the user asks what works for them, why some videos did better, to learn again from their results, or says they clicked "Learn again" with Claude in the chat.
---

# What works for this creator

## Find Labs

```bash
for d in "$(git rev-parse --show-toplevel 2>/dev/null)" "$LABS_HOME" "$(cat ~/.config/labs/home 2>/dev/null)" ~/content-lab; do [ -n "$d" ] && grep -qs '"name": "content-lab"' "$d/package.json" && { echo "$d"; break; }; done
```

- **It prints nothing:** Labs isn't installed. Run the `setup` skill (`/labs:setup`) first.
- **It prints a folder:** run every command below from there (`cd "<folder>"`).
  - Run `npm run workspace` to see the active workspace and its language.
  - Read the workspace's `CLAUDE.md`, the creator's brand rules, and follow it.

## Steps

1. Run `npm run plan -- claude-profile`. It prints:
   - the evidence: every video's words, its hook (the first ~3.5 s), its length and its result against the account's usual views (winner ≥ 1.5×, flop < 0.67×);
   - saved references;
   - the current profile, with the creator's notes;
   - the brand file;
   - the JSON shape.
2. Read it properly and find the patterns that separate winners from flops *for this account*. Look at:
   - format;
   - the hook;
   - who is on camera;
   - length;
   - topic;
   - tone.

   No generic advice.
   - Every point cites the refs it rests on: `[video:<id>]`, `[post:<id>]` or `[<reference id>]`.
   - Say when something is thin ("one video so far").
   - "What you can film" lists the real people, places, events and props seen in the videos.
   - "Test next" is concrete.
3. Save `{works, formats, canFilm, voice, avoid, test}` to a temporary JSON file. Each one is an array of strings, written in the workspace language. Then run `npm run plan -- set-profile <file>`. Add `--request <id>` if there was an open request. This keeps the creator's "Your notes" section untouched and closes the request.
4. In the chat, give 3-5 lines on what you found. The full profile is in the app (Ideas tab → What works for you).
