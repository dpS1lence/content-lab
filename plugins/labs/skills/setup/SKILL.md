---
name: setup
description: Install, update or start Labs, the free creator app that learns what works from your own videos and results, suggests what to film next and edits the footage with AI. Use when the user wants to set up, install, open, start or update Labs, or when another Labs skill can't find the Labs folder.
argument-hint: "[update]"
---

# Set up, start or update Labs

Labs is a local app (http://localhost:4500) from https://github.com/dpS1lence/content-lab. It runs on the user's own machine. The user's brand and data live in a separate **workspace** folder, never inside the Labs folder.

## 1. Find Labs

```bash
for d in "$(git rev-parse --show-toplevel 2>/dev/null)" "$LABS_HOME" "$(cat ~/.config/labs/home 2>/dev/null)" ~/content-lab; do [ -n "$d" ] && grep -qs '"name": "content-lab"' "$d/package.json" && { echo "$d"; break; }; done
```

- **It prints a folder:** Labs is installed there. Skip to step 3. If the user asked to update (`$ARGUMENTS` is `update`, or they said so), run `git -C "<folder>" pull --ff-only && npm --prefix "<folder>" install`. Then go to step 5.
- **It prints nothing:** install it (step 2).

## 2. Install

1. **Check the machine.** Run `uname -sm` (on Windows Claude Code runs commands in Git Bash, so this works there too; it prints `MINGW64_NT…` or `MSYS_NT…`), `node -v`, `git --version`, `uv --version` and `ollama --version`, plus `brew --version` on a Mac and `winget --version` on Windows.
   - **Supported:** macOS on Apple silicon (fastest: captions and face tracking run on its GPU), Windows 10/11 x64 and Linux x64 (Ubuntu 22.04+, Debian 12, Fedora…). There, everything runs on the CPU: captions and face tracking take a few times longer, and an NVIDIA GPU speeds up captions. Intel Macs work like Linux. ARM Windows/Linux are untested. Say which applies before going on.
   - Windows support hasn't been run on a real Windows machine yet: if something fails there, tell the user plainly, show the error and the doctor's fix.
   - Labs needs **Node 22+ and git** everywhere. Plus: **Homebrew** on a Mac; **winget** on Windows (built in as "App Installer"; Chocolatey or Scoop also work); **curl** and `sudo` rights on Linux. `npm run setup` installs the rest (ffmpeg, uv, the Python tools).
   - Missing Node or git: give the official route and ask before installing system tools yourself. Mac: `brew install node git`. Windows: `winget install OpenJS.NodeJS.LTS Git.Git` (then open a new terminal). Linux: Node from https://nodejs.org or NodeSource (distro packages are often too old), `sudo apt-get install git`.
   - Ollama is optional. It's the free local text model; without it, Claude writes the ideas in the chat.
2. **Ask where to put it.** The default is `~/content-lab`. Then:
   ```bash
   git clone https://github.com/dpS1lence/content-lab "<folder>"
   cd "<folder>" && npm install
   mkdir -p ~/.config/labs && printf '%s\n' "<folder>" > ~/.config/labs/home
   ```
3. **Install the local tools:** `npm run setup`, in the background.
   - It installs ffmpeg and uv (Homebrew / winget / apt, dnf or pacman), yt-dlp, the captions engine (mlx-whisper on Apple silicon, faster-whisper elsewhere), PySceneDetect, DeepFilterNet, face tracking (MediaPipe and rembg off a Mac), Ollama on Windows/Linux, and a local text model. On Linux it also installs the libraries video rendering needs.
   - On Linux the system packages need `sudo`: if it can't ask for the password from the background, it lists the commands at the end. Give them to the user to run in their own terminal, then re-run `npm run setup`.
   - On a Mac it doesn't install Ollama: point the user to https://ollama.com. Add `-- --no-ollama` to skip Ollama and the ~7 GB model.
   - It takes a while and downloads models. Tell the user, and carry on with step 3 meanwhile. On Windows, a new terminal may be needed before the new tools are on PATH (Labs finds them anyway).

## 3. The workspace (the user's brand and data)

Run `npm run workspace` in the Labs folder.

- **It already points to the user's own workspace:** keep it.
- **It shows the example brand (Planly) and the user wants their own:**
  1. Ask for three things:
     - the creator's or brand's name;
     - the language for the app and the AI's writing: `en` or `bg`;
     - where to keep the workspace. The default is `~/labs-workspace`, outside the Labs folder, so updates never touch it.
  2. Create and activate it:
     ```bash
     npm run workspace -- new "<workspace>" --name "<Name>"
     npm run workspace -- use "<workspace>"
     ```
     Set `language` in `<workspace>/workspace.json`.
  3. Fill in `<workspace>/brand/context.md` by interviewing the user briefly:
     - who they are;
     - who the audience is;
     - what they sell or offer, with real features and prices only;
     - how they talk;
     - what they never say.
     Every idea and edit reads this file, so it matters more than anything else here.
  4. Point them to:
     - `brand/theme.json` for colors and the caption style;
     - `brand/assets/` for logos;
     - the `footage` folder in `workspace.json`, where raw clips and renders go.

Suggest they keep the workspace in its own **private** git repo if they want history.

## 4. Check

Run `npm run doctor`. Sum up what's ready and what's off, with the one-line fix for each. Don't paste the whole output.

## 5. Start

- **Labs is already running** (`curl -s -o /dev/null -w '%{http_code}' http://localhost:4500` gives 200): say so.
- **Otherwise:** run `npm run labs` in the Labs folder, in the background.

Give the user http://localhost:4500 and the next steps:
- **Videos → Results:** connect a Business or Creator Instagram account. The page walks them through it. The token stays in the workspace's `.env`, and Labs only reads.
- **Ideas:** pick *Claude in the chat*, press *Come up with ideas*, then run `/labs:ideas`. Or just ask "what should I film next?".
- **Videos → ＋ New video:** drop in footage, then run `/labs:video <id>`.

## Rules
- Never put the user's data in the Labs folder. Never commit it to the Labs repo.
- Never delete a workspace, footage, or the Labs folder.
