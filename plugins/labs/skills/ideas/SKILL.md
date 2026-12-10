---
name: ideas
description: Come up with video ideas in Labs, built on what actually worked for this creator (their own videos and results) and their saved references. Use when the user asks what to film next, asks for video or content ideas, or says they clicked "Come up with ideas" with Claude in the chat.
argument-hint: "[topic]"
---

# Video ideas from what works for this creator

## Find Labs

```bash
for d in "$(git rev-parse --show-toplevel 2>/dev/null)" "$LABS_HOME" "$(cat ~/.config/labs/home 2>/dev/null)" ~/content-lab; do [ -n "$d" ] && grep -qs '"name": "content-lab"' "$d/package.json" && { echo "$d"; break; }; done
```

- **It prints nothing:** Labs isn't installed. Run the `setup` skill (`/labs:setup`) first.
- **It prints a folder:** run every command below from there (`cd "<folder>"`).
  - Run `npm run workspace` to see the active workspace and its language.
  - Read the workspace's `CLAUDE.md`, the creator's brand rules, and follow it.

## Steps

1. Run `npm run plan -- claude-ideas` (add `--topic "$ARGUMENTS"` if the user gave a topic). It prints:
   - the open request: how many ideas, the topic, the funnel stage, and the remix ↔ experiment mix;
   - the creator's profile, with their own notes first;
   - winners and flops, judged against the account's usual views;
   - saved references;
   - liked and disliked ideas, and titles already used;
   - the brand file;
   - the JSON shape.

   If it says the open request is for the profile, run the `profile` skill instead.
2. Think properly, then write the ideas:
   - in the workspace language, for this creator's brand;
   - respect the count and the remix/experiment split;
   - a **remix** (`"bet": "proven"`) names the winner it builds on in `inspiredBy`, and says in `why` what it keeps and what it changes;
   - an **experiment** names the saved reference whose format it borrows;
   - each idea has a strong hook and 3-6 shots this creator can actually film (see "What you can film" and their notes);
   - real features and prices only, from the brand file;
   - no generic advice: every idea rests on this account's evidence.
3. Save them as a JSON array to a temporary file, then run `npm run plan -- add-ideas <file>`. Add `--request <id>` if there was an open request. They appear live in the app's "New" stack, and the request closes.
4. In the chat, reply briefly: each title with one line on it. The full ideas are in the app at http://localhost:4500 (Ideas tab).

The user votes 👍/👎 in the app, and that steers the next batch. **Make this video** turns an idea into an editor project (`/labs:video <id>`).
