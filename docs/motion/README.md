# Wortschatz — how it works

A 50-second, silent motion graphic that shows the app end to end. It is a
standalone HTML composition, not a screen recording: every phone screen, tap and
caption is hand-built and animated on one seekable timeline.

- **Video:** [`wortschatz-how-to.mp4`](wortschatz-how-to.mp4) — 1080×1920, 30 fps, H.264
- **Poster:** [`poster.png`](poster.png) — frame at 47.5 s
- **Source:** [`how-to.html`](how-to.html) + [`assets/`](assets)

## Chapters

| Time      | Chapter          | What happens                                                           |
| --------- | ---------------- | ---------------------------------------------------------------------- |
| 0:00–0:05 | Intro            | The rounded-square mark draws itself; the wordmark settles underneath. |
| 0:05–0:12 | 01 · Add         | "Add with AI" fills a new card, then saves it into the library.        |
| 0:12–0:18 | 02 · Organise    | A word is dragged into a section; the coverage ring and counts update. |
| 0:18–0:26 | 03 · Practise    | A flashcard flips into a quiz with a dimmed card behind it.            |
| 0:26–0:32 | 04 · Read        | A book opens; a tapped sentence shows Persian and becomes a note.      |
| 0:32–0:38 | 05 · Watch       | Bilingual subtitles, playback and a "Words in this video" card.        |
| 0:38–0:44 | 06 · Get feedback| A writing check is graded; focus areas and recent checks appear.       |
| 0:44–0:50 | Outro            | The mark, wordmark and the four pillars close the piece.               |

## Preview and scrub

Open `docs/motion/how-to.html` directly in a browser. During normal playback the
timeline runs once and a replay button appears at the end; press **Space** or
click **↻** to restart.

Append a time in seconds to freeze on an exact frame:

```
how-to.html?t=21        # quiz chapter
how-to.html?t=47.5      # poster frame
how-to.html?record&t=47.5
```

`?record` hides the replay button, which is what the renderer uses. `?t=` seeks
deterministically and marks the composition finished, so it is also the quickest
way to inspect a single beat while editing.

## Rendering

```bash
npm run motion
```

The script records the page in Chromium at 1080×1920, trims the browser's
start-up lead-in from the end of the recording, encodes H.264 with `+faststart`,
and writes both `wortschatz-how-to.mp4` and `poster.png`.

Requirements:

- `ffmpeg` and `ffprobe` on `PATH` (used for probing and encoding).
- Playwright's Chromium (`npx playwright install chromium`) **or** a system
  browser via `CHROMIUM_PATH=/usr/bin/chromium npm run motion`.
- Playwright's own ffmpeg build for video capture: `npx playwright install ffmpeg`.
  The system `ffmpeg` is not enough here; Playwright records WebM itself before
  the script re-encodes it.

## How the timeline works

The composition is 540×960 CSS px. `fit()` scales it to the window, so the
1080×1920 render viewport shows it at 2×. Keep `html, body` at `height: 100%`:
if the body is only as tall as the stage, `place-items: center` centers the
unscaled box and the 2× stage is shifted upward, cropping the top and exposing
the page background at the bottom.

All animations are created paused with `fill: 'both'` and positioned by
`seek(seconds)`, which sets each animation's `currentTime`. Text and state
changes that cannot be expressed as keyframes go through `cue(at, fn)`, so
seeking backwards is exact too. Moves with more than two phases use a single
full-length `span()` rather than several animations on the same property.

The page exposes:

```js
window.__motion = { duration: 50, seek, play, pause, ready }
window.__motionDone // true when playback reaches the end
```

No audio is recorded; the piece carries its meaning in the captions and the
on-screen UI.

## Files

| Path                    | Purpose                                                            |
| ----------------------- | ------------------------------------------------------------------ |
| `how-to.html`           | Stage, six app screens, captions, intro/outro, SVG icon sprite.    |
| `assets/motion.css`     | Tokens, phone mockup, app chrome, cards and caption styling.       |
| `assets/motion.js`      | Timeline, cues, ripples, playback API and responsive fit.          |
| `assets/fonts/`         | Self-hosted Inter, Vazirmatn and Lora, so the file works offline.  |
| `scripts/motion.mjs`    | Playwright recorder, trim, H.264 encode and poster capture.        |
