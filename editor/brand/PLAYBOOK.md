# Short-form playbook

> The default playbook. A workspace can replace it with its own `brand/PLAYBOOK.md` (same headings).

How TikTok, Instagram Reels and YouTube Shorts decide what to push, and how the lab turns that into defaults. None of the platforms publish their exact ranking. What follows is the consensus from their own creator guidance and widely shared creator data, so treat it as a set of strong defaults and keep testing.

## What the algorithms reward

| Signal | Why it matters | What we do |
|---|---|---|
| **Swipe-away in the first 1–3 s** | The earliest and strongest signal. A video that loses people in second 1 never gets wider distribution. | Text hook on screen **from frame 1**; speech starts within 0.5 s; no logo intros. `lab check`: `hook`, `cold-open`. |
| **Average watch time / completion** | Finishing (and rewatching) a short video beats half-watching a long one. | Target **20–45 s**; auto-cut silence and fillers; a short ending (≈3.5 s, just the CTA) instead of a long outro. Checks: `length`, `dead-air`, `fillers`, `outro`. |
| **Rewatches / loops** | Loops add watch time beyond 100 %. | Optional: end card off and the last line written to flow into the first. |
| **Shares, saves, comments** | Weighted above likes; a "save" means "useful". | Scripts give a reason to save (lists, steps, numbers); end with a question; CTA in the caption as well as on screen. |
| **Visual novelty** | People scroll on when nothing changes. | The **auto-director** guarantees a visual change at least every ~2.8 s (framing changes, B-roll, stickers), never extra text. Checks: `interrupts`. |
| **Sound-off viewing** | Most short-form viewing starts muted. | Burned-in captions, word by word, inside the safe zone. Check: `captions`. |
| **Search / topic understanding** | Platforms transcribe speech and read on-screen text and captions for search. | Say the keyword out loud early ("scheduling software", "online payments"); a keyword-rich post caption; 3–5 specific hashtags. Check: `seo`. |
| **Originality** | Reposts with other apps' watermarks are reportedly demoted (Instagram has said so publicly). | Clean exports from the lab, never re-uploads of TikTok downloads. 1080×1920, 30 fps, high bitrate. |

## Motion language (auto-director, `src/lab/director.ts`)

Applied to the footage layer only, so text never shakes.

**Rhythm engine (default, `src/lab/rhythm.ts`).** The cut follows the performance instead of a timer:
- Shot length follows the speech energy: loud, fast phrases get short shots (~1.8 s), calm explanation longer ones (up to ~4 s); the hook cuts fastest. Lengths vary like a human edit (`lab check` flags a metronome).
- Punchlines (a "!", an emphasis word, a loud sentence end) are **held** in one tight take, then the next shot breathes out with a pull.
- Framing has three levels (wide / medium / tight), chosen by intensity and never repeated back to back, sized on the tracked face (tight ≈ face at 30 % of frame height; 4K footage may go tighter without blur).
- Snap zooms land on emphasis words: the listed ones plus loudness peaks, at most one per ~5 s.
- Cuts snap to the music beat when a beat falls in the word gap, and never land on a blink.

The classic rules below still apply when footage has no analysis (`director.engine: "classic"`).

- **Frame changes:** every shot alternates **wide (1.0) ↔ tight (1.14)** framing around the face. This hides jump cuts and resets attention.
- **Pattern interrupts:** a continuous take longer than `maxShotMs` (2.8 s) is split between words, so a framing change lands in a natural pause.
- **Push:** a slow 6 % push-in on every shot, so even a static talking head is never still.
- **Pull:** opening reveal on shot 1, and every 5th shot for variety.
- **Snap:** a fast 18 % zoom on emphasis words (`director.emphasis`, or any word ending in "!").
- **Whip:** a motion-blur slide when cutting to different footage (B-roll, screen recording).
- **Shake / Flash:** reserved for big moments; added by hand.

## Sound design (`src/lab/sound.ts`, `src/lab/music.ts`)

- **Voice first:** every recording goes through the voice chain on ingest (denoise → de-mud → presence → de-ess → compression → expander), then the export is normalized to −14 LUFS.
- **The payoff is an event:** a riser builds into it, the music pulls out for ~0.5 s just before (the breath), then slams back with a short lift and a bass drop on the word. Payoff = `sound.payoffMs`, else the loudest result line in the last part of the video.
- **Music works with the cut:** framing changes land on the beat when they can; `music.align: "payoff"` offsets the track so its own drop hits the payoff.
- Every sound is still opt-in per video (the user picks riser and drop like any other role).

## Structure of a Short (≈ 30 s)

1. **0–2 s: Hook.** A problem or bold claim in speech, with a visual on screen from frame 1: "Stop losing hours in spreadsheets".
2. **2–8 s: Stakes.** Why it matters for the viewer.
3. **8–24 s: Value.** 2–3 concrete steps or features (screen recording in `PhoneFrame`, B-roll). Re-hook around the middle with a spoken turning word ("Now", "and the most important part…") + snap zoom, not a text card.
4. **24–28 s: Payoff + CTA.** A result ("80 % less admin") and a question for the comments.
5. **≈ 3.5 s: Ending** (picked per video): the app end card (your product in a phone + one CTA), the CTA over the last line, or no CTA for a loop. Long enough to read; nothing but the CTA.

## Hook formulas (examples)

- Problem: "Still chasing payments by hand?"
- Number: "3 things every studio owner should automate"
- Contrarian: "A spreadsheet is not a booking system."
- Result: "How Elena saves 80 % of her admin time"
- Curiosity: "This is why customers pay late"

Use `overlays.hook.variants` to render 2–3 hooks of the same video and test them (Instagram trial reels, separate TikTok posts on different days).

## Content strategy: TOFU / MOFU / BOFU

Each video has one job, set in `strategy.funnel`, and the lab adapts the CTA, end card and checks to it. Data lives in `src/lab/strategy.ts`.

| Stage | Job | Content | CTA | Watch | Mix |
|---|---|---|---|---|---|
| **TOFU** | Reach people who don't know us | Pains, mistakes, myths, "explain like I'm 5", speed-run lists | Soft: follow / save / comment an answer. **No demo pitch**: cold viewers swipe | Views, 3-s hold, shares | ~60 % |
| **MOFU** | Build trust | How-tos, feature demos (screen recordings), behind the scenes, client stories | Comment keyword → DM with a template/guide | Saves, profile visits, follows | ~30 % |
| **BOFU** | Convert | Testimonials, results, objections ("too expensive?"), pricing, migration | "Book a demo", comment "DEMO" | Demo bookings, DMs | ~10 % |

The board shows the live mix against the 60/30/10 target. Without TOFU there are no new viewers, and without BOFU there's no revenue.

## Script frameworks

Claude writes the script beat by beat before filming (status **Script**) and asks you to pick the hook in the monitor. `lab script <id>` prints it as a teleprompter.

- **Results first (pink):** Results first → What you did → What you'll learn → Step A → Step B → Step C → Stay. Best for MOFU/BOFU.
- **Common belief → better way (blue):** Common belief → Contradict → Stay → Why → Better way → Best way. Best for TOFU/MOFU. The "best way" is where the product naturally fits.
- **Re-hook → won't work unless (yellow):** Re-hook → "Since you're watching…" → Won't work → Unless → Stay → How. Best for TOFU/BOFU.
- **N things in 60 seconds:** promise + timer → items → best item last → keyword CTA. Best for TOFU.

Each framework has a **Stay** beat: an explicit reason to keep watching (an open loop or a promised payoff). That is the scripted version of the mid-video re-hook.

## Hook formulas

Claude drafts hooks from these formulas (in `src/lab/strategy.ts`) and offers 2–3 as a decision in the monitor. 
"Everyone tells you X, but no one tells you Y" · "Let's come clean about X" · credibility first · "X explained like I'm 5" · "People are beginning to realize [odd claim]" · "Is it possible to [result] in [very short time]?" · "N things in 60 seconds, the last one…" · result with a number · "If you [situation], watch this" · "Stop doing X" · "Mistake #1".

## Test → distribute

TikTok doesn't penalize near-identical uploads, so it's the test bench:
1. Claude writes 2–3 hook variants (`overlays.hook.variants`).
2. `lab render <id> --variants` renders one file per hook; they appear under Renders in the monitor.
3. Post every version on TikTok. After 48 h, tell Claude the winner (or pick it in the monitor when Claude asks); it's stored as `overlays.hook.winner`.
4. Normal renders now use the winning hook. Post that version to Instagram, YouTube and Facebook.

Comment-keyword CTAs ("Comment SCHEDULE") turn viewers into comments, which are a strong ranking signal, and into DMs. Pair them with a DM auto-reply tool.

## Posting checklist

- Upload natively to each platform (no cross-posted watermarks); add trending audio in-app at low volume if you use it. The lab's music bed sits at 12 %.
- Cover = frame 1 (the hook is already on it).
- Caption: keyword sentence + question + CTA, then 3–5 hashtags (e.g. `#smallbusiness #yogastudio #bookingapp #yourbrand`).
- Post consistently (3–5 per week beats bursts); run recurring series ("Studio tip #4").
- Check the 3-second retention and average watch time in each platform's analytics after 48 h; log the numbers in `publish.links` notes and compare hooks.
