# Labs

**Know what to film next, and get it edited.**

Labs is a video studio for people who make their own short videos (Reels, TikTok, Shorts). It looks at what actually worked on *your* account, suggests your next videos based on that, and edits the footage with you.

![Every video in one place, with its views](docs/screenshots/videos.jpg)

## The problem

If you post short videos for your business, this probably sounds familiar:

- **Some videos take off and most don't, and you can't say why.** Was it the hook? The person on camera? The length? The topic?
- **The advice out there isn't about you.** "Hook them in the first 3 seconds" is true for everyone and doesn't help you decide what to film on Saturday.
- **Ideas run out.** You stare at a blank note, or copy a trend that doesn't fit your brand.
- **Editing eats your evenings.** Cutting, captions, music, the logo at the end: an hour of work for 30 seconds of video.
- **Nothing is connected.** Ideas sit in your notes, footage in a folder, numbers in Instagram. You never learn from one video to the next.

## How Labs solves it

Labs turns your videos into a loop that gets better every time you post:

**idea → video → results → it learns what works for you → better ideas**

### 1. It learns what works for you

Labs goes through every video you made and every post's numbers, then writes down in plain words what works *for your account*: your winning formats, what fell flat, what you can realistically film, and what to try next. Every point links to the videos it's based on, so you can check it.

Each video is compared with your own usual views, not with big creators. "3.5×" means three and a half times what your videos normally get.

### 2. Ideas built on your winners

Ask for new ideas and you get two kinds:

- **Remixes** keep what made one of your best videos work and change the angle.
- **Experiments** borrow a format from a video you saved because you liked it.

Every idea comes with the opening line, the shots to film, and why it should work. One click turns it into a video project.

![New ideas, each built on a real winner](docs/screenshots/ideas.jpg)

### 3. Save what inspires you

Paste a link to a TikTok, Reel or YouTube Short you liked. Labs downloads it, listens to it, and explains how it's made: the hook, the structure, why it works, and how your brand could use it.

![Inspiration: saved videos, broken down](docs/screenshots/inspiration.jpg)

### 4. Edit with AI, and keep the last word

Drop in your footage. Labs, with [Claude](https://claude.com/claude-code) doing the editing, cuts out the pauses and adds captions, camera moves, graphics, sound and music, then checks the result. When something is a matter of taste, like which song or which ending, it asks you and shows you the options on your own video. It remembers what you pick, so the next video starts from your taste.

Prefer to do it yourself? Open the timeline and move things around. Claude keeps what you changed.

![Preview: watch the video and see how the post did](docs/screenshots/preview.jpg)

![Edit: the timeline, with every clip, caption, sound and song](docs/screenshots/edit.jpg)

### 5. See how it did

Connect your Instagram account and Labs reads every post's views, watch time, likes, shares and saves. It matches each post to its video and feeds the results back into step 1. It only reads: it never posts for you.

![Results: every post and its numbers](docs/screenshots/results.jpg)

## A real example

The screenshots come from a real account: a small team in Bulgaria that makes an app for dance schools and other kids' activity schools. They film on a phone, mostly at dance competitions, and their account is small. Faces, names and numbers are blurred.

- **One video took off.** They interviewed a parent at an event about how they keep up with their kids' classes, and the video opens straight on the answer: "In a Viber group." It became their best video by far, **many times their usual views**.
- **Labs found the pattern.** Real people at a real event, a cold open on the answer, and the app as the reply to a problem someone just named. Short videos were watched most of the way through; longer talks weren't. Videos announcing an offer did worse than usual.
- **So the next ideas follow it.** The same question-at-an-event format with a new question for parents. A 15-second backstage skit with a school owner, building on a skit that did well. A customer testimonial that starts with the problem instead of a name and an introduction.

The AI writes in your language: here, Bulgarian.

## Who it's for

Anyone who films their own short videos to grow something:

- a dance studio, gym, café or shop filming where things happen
- a small software team showing its product through real customers
- a coach, teacher or freelancer building an audience
- a creator who wants to know why some videos work and others don't

## Good to know

- **It runs on your computer.** Your footage and numbers stay with you.
- **Free to start.** It uses free AI that runs on your machine. Claude gives the best ideas and edits.
- **Your brand, your rules.** Your name, colors, logos and "never say this" rules live in your own private folder, not in this code.
- **English and Bulgarian**, switchable in the header.
- **Mac, Windows or Linux.** Fastest on a Mac with Apple silicon (captions and face tracking run on its GPU). On Windows 10/11 and Linux (x64) everything works on the CPU, a few times slower; an NVIDIA GPU speeds up captions. See [what you need](docs/setup.md#what-you-need).

## Get started

There are two ways to get Labs, and both are free.

### The easy way: with Claude

If you use [Claude Code](https://claude.com/claude-code), add Labs as a plugin:

```text
/plugin install labs --marketplace dpS1lence/content-lab
```

Then say **"set up Labs"**. Claude downloads it, installs what it needs, asks about your brand and opens the app. After that, just talk to it:

| Say | Or type | What happens |
|---|---|---|
| "What should I film next?" | `/labs:ideas` | New ideas, built on your best videos |
| "What works for me?" | `/labs:profile` | Claude reads your videos and results and updates what works for you |
| "Edit video 2026-12-…" | `/labs:video <id>` | Claude edits it and asks you about music, B-roll and endings |
| "Start Labs" / "Update Labs" | `/labs:setup` | Opens the app, or gets the latest version |

### Download it yourself

```bash
git clone https://github.com/dpS1lence/content-lab
cd content-lab
npm install
npm run setup     # installs the tools it needs, once
npm run labs      # then open http://localhost:4500
```

Everything else, from what you need installed to setting up your own brand, is in [docs/setup.md](docs/setup.md).

## License

[PolyForm Noncommercial 1.0.0](LICENSE): free for personal, research, education and other non-commercial use. Commercial use needs a separate license from the author.

The editor is built on [Remotion](https://www.remotion.dev), which has its own license: companies with more than 3 people need a Remotion company license. 3D emoji: [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT).
