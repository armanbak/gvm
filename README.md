# Wortschatz

A German vocabulary manager for Persian-speaking learners: words with articles,
plurals, Persian meanings, German explanations and examples — organised into
categories and sections, with Learn, Quiz and Verb-group practice built on top.

![Import and export on a phone](docs/screenshots/import-mobile-390x844.png)

## What is in the box

- **Library** — search, filter by type/article/known/starred/CEFR, multi-select
  and bulk actions, pagination that keeps your filters.
- **Word editor** — validated with the same schema the API uses, so the message
  you see is the message the server would send.
- **Categories and sections** — one word can live in several sections without
  being copied.
- **Practice** — flashcards, articles and verb-preposition quizzes, verb groups
  sorted by frequency.
- **Read** — a curated shelf of public-domain German books from Project
  Gutenberg (plus your own `.txt` uploads), a full-text reader with saved
  position, highlights and notes, typography controls, in-book search and
  one-tap Persian translation of any passage.
- **Exam practice** — AI-generated Goethe-Institut and ÖSD theme guides for
  A2–C1, each with original practice questions, key vocabulary and Redemittel,
  saved as reusable JSON. Clearly labelled practice material, not official
  exam questions.
- **Text Check** — write or photograph German and get a corrected text plus a
  Goethe/telc/ÖSD-style grade calibrated to the chosen level. The matching
  **Sprechen** tab records a short presentation or a read-aloud sentence and
  returns a faithful transcript, examiner feedback and concrete pronunciation
  fixes. The recording is sent to Gemini once and is never stored.
- **AI** — Gemini writes or proof-reads an entry; every answer goes through a
  review step first.
- **Appearance studio** — five neutral theme packs, ten accent palettes
  including a custom colour, eleven self-hosted typefaces with independent
  interface and learning fonts, separate weight and text-size controls, eight
  animated backgrounds (plain, aura, mesh, paper, grid, dots, sunset, aurora),
  flat/elevated/glass cards, density, corner and layout-scale controls, named
  presets and a reduced-motion switch. Everything syncs with the account.
- **Import and export** — full backup, spreadsheet CSV, and three ways to bring
  words in (see below).

## See it in motion

[Watch the 50-second how-to](docs/motion/wortschatz-how-to.mp4) — add, organise,
practise, read, watch and get feedback in one pass. The
[poster](docs/motion/poster.png) and the
[seekable HTML composition](docs/motion/how-to.html) live in `docs/motion/`.

## Stack

| Layer | Choice                                                                 |
| ----- | ---------------------------------------------------------------------- |
| Web   | React 18, TypeScript, Vite, Redux Toolkit Query, Tailwind v4, Radix UI |
| API   | Cloudflare Workers, Hono, Zod, Drizzle ORM, D1 (SQLite, FTS5)          |
| Tests | Vitest (unit / web / worker projects), Testing Library, Playwright     |

## Getting started

```bash
npm run setup      # install + apply the local D1 migrations
npm run dev        # Vite on :5173, the Worker on :8787 (proxied by Vite)
```

Open <http://localhost:5173>. Create a profile, then either type a word by hand
or paste a list into **Import & export → Word list**.

`npm run seed` loads a demo account (3 categories, 6 sections, 12 words) if you
want something to look at.

### Gemini key (optional)

Copy `.dev.vars.example` to `.dev.vars` and put one or more keys in
`GEMINI_API_KEYS`, separated by commas, semicolons or whitespace, then restart
`npm run dev`. Instant Persian lookups rotate across the keys and probe at most
three healthy keys per tap, with at most two requests in flight and a 1.5 s hedge
for a slow tap; a key that hits a quota or auth error rests briefly and is not
retried in the same tap. The rest stay in rotation for the next tap, so every
configured key remains reachable without one tap bursting the whole ring. Once a
key has answered, the next tap reuses it until it cools (including a key that
just served Add with AI), and the browser remembers the last answering slot so a
fresh worker still starts there; before any success, taps rotate across the
ring. A tap
that starts with every key cooling probes one and reports the wait. When the lite
keys are exhausted, the bubble walks the healthy stable-model ring once before
giving up — the same ring Add with AI searches — so one working key is enough.
Background prefetch is throttled separately so it leaves quota for the words you
actually tap.

Google applies Gemini quota per **Google Cloud project**, not per API key. Keys
created in the same project all share one quota, so rotating them cannot
multiply the limit; create each key in its own project if you want independent
buckets. Without a key the app still works; only the AI buttons reply with
`No Gemini API keys are configured on the server.`

For a deployed Worker:

```bash
npx wrangler secret put GEMINI_API_KEYS
```

## Backup and restore

Everything lives under **Settings → Your data** and **Import & export**
(`/import`).

### Exporting

Open the **Export** dialog from Settings, from the Import & export header, or
from the Library's menu (including _this scope_ or _selected words_), and pick a
format:

- **Backup (JSON)** — the whole folder tree: categories, sections, every word
  with its meanings and examples, plus the words that have no section. This is
  the file to move between profiles or machines.
- **Spreadsheet (CSV)** — one row per word (`lemma`, `type`, `article`,
  `plural`, main Persian meaning, explanation, two examples, section, category),
  UTF-8 with a BOM so Persian script survives Excel.

The file is named `wortschatz-backup-YYYY-MM-DD.json` or
`wortschatz-words-YYYY-MM-DD.csv`.

### Importing

Three tabs, one review screen, and **nothing is written until you press
Import**:

| Tab         | Paste                                    | What happens                                        |
| ----------- | ---------------------------------------- | --------------------------------------------------- |
| AI answer   | the JSON your model returned             | validated against the same schema the API uses      |
| Word list   | one German word per line                 | sent to Gemini in batches of ten, then reviewed     |
| Backup file | a backup JSON (new or older `v1` format) | read, and offered as a merge — or as a full replace |

The review screen shows what will be written: the lemma, its type and article,
the main meaning (editable in place) and any word the model flagged with
`needsReview`. Words your library already has are marked _Already in your
library_ and start on **Skip** — you choose _Keep both_, _Replace existing_ or
_Add to section only_ per word. The header always says
`N of M words will be imported`.

**Merge** adds what is missing and leaves the rest alone. **Replace** is
destructive: it asks you to type `REPLACE`, then wipes the library and writes
the file's contents in its place.

Older backups (`wortschatz-export/v1`) work too — they are read through the
same review screen, and their _Replace_ mode goes through the original
`POST /api/backup` route.

### Files and API

| Route                      | Purpose                                                                      |
| -------------------------- | ---------------------------------------------------------------------------- |
| `GET /api/export`          | nested wrapper for any scope (`library`, `category`, `section`, `selection`) |
| `POST /api/import/commit`  | write the reviewed words in one D1 batch                                     |
| `POST /api/import/restore` | wipe the library, then replay a backup through `commit`                      |
| `GET /api/import/existing` | keys of the words you already own (for duplicate hints)                      |
| `GET/POST /api/backup`     | the original flat v1 export and its merge/replace modes                      |

## Scripts

| Command            | What it does                                                       |
| ------------------ | ------------------------------------------------------------------ |
| `npm run dev`      | Vite + `wrangler dev` together                                     |
| `npm run migrate`  | apply migrations to the local D1                                   |
| `npm run seed`     | load the demo account                                              |
| `npm run icons`    | regenerate the PWA icons and manifest                              |
| `npm run motion`   | render the how-to video and poster (see `docs/motion/README.md`)   |
| `npm run verify`   | typecheck + lint (zero warnings) + all three test projects + build |
| `npm run test:e2e` | Playwright smoke test (starts both dev servers)                    |
| `npm run build`    | build the SPA and dry-run the Worker bundle                        |
| `npm run deploy`   | build, apply remote migrations, `wrangler deploy`                  |

The Playwright run also writes the screenshots in `docs/screenshots/`
(390×844 and 1440×900).

## Repository layout

```
shared/            Zod schemas, prompts, pure operations — used by both sides
apps/web/          the SPA
apps/worker/       the Hono API, D1 repositories, migrations consumer
migrations/        SQL migrations
e2e/               Playwright specs
docs/              DECISIONS.md, screenshots and the how-to motion graphic
```

Every non-obvious choice is recorded in [`docs/DECISIONS.md`](docs/DECISIONS.md).
