# Decisions

Every non-obvious choice made while building **Wortschatz**. When something in the
brief was ambiguous, the simplest sensible option was taken and recorded here.

## Tooling and layout

- **npm workspaces** (`shared`, `apps/web`, `apps/worker`) instead of a heavier
  monorepo tool — the repo has three packages and no publishing pipeline.
- **`wrangler.toml` lives at the repository root** with `main = apps/worker/src/index.ts`
  and `[assets] directory = apps/web/dist`, so one `wrangler deploy` ships the API
  and the SPA as a single deployable unit.
- **`migrations_dir = "migrations"`** is set per `[[d1_databases]]` (wrangler v4 no
  longer accepts a top-level `migrations_dir`). SQL files live in `/migrations`.
- **`run_worker_first = true`**: the Worker handles every request and delegates
  non-`/api` paths to the assets binding, so the strict security headers are
  applied to HTML, JS and fonts too — not only to API responses.
- **Three Vitest projects** (unit / web / worker) with separate config files
  instead of one config, because `@cloudflare/vitest-pool-workers` needs its own
  pool and its own wrangler file (`vitest.wrangler.toml`, no assets binding).
- **Project references were dropped** in favour of `tsc -p <pkg> --noEmit` per
  package; `shared` is consumed through its `exports` map, which keeps a single
  copy of the types without composite builds.

## Visual design

- Tailwind **v4 CSS-first** setup: `@theme inline` maps every design token to a
  CSS variable defined in `styles/tokens.css`, so themes switch by changing
  variables on `<html data-theme>` rather than by swapping classes.
- The `dark:` variant is bound to `[data-theme]`, not `prefers-color-scheme`,
  because the user can override the OS preference from Settings.
- Category colours are exposed as a `data-cat` attribute → `--cat` custom
  property (light and dark variants) rather than eight utility classes.
- **Extra `--*-strong` colour tokens** (`der-strong`, `die-strong`, `das-strong`,
  `success-strong`, `danger-strong`, `warning-strong`): the spec's article colours
  are used for the 22 px lemma (large text, 3:1) and for dots/borders, while the
  darker strong variants are used for 12 px badge text and filled buttons, which
  need 4.5:1. Example: `#D4607A` on `#FBE8ED` is 3.11:1, `#A84056` is 5.06:1.
- **`--text-muted` was nudged from `#6B7080` to `#686D7D`**: the spec value scores
  4.495:1 on `--bg: #F6F4EF`, i.e. just under AA. The new value is 4.69:1 and is
  visually indistinguishable.
- Dark-mode soft article backgrounds are `rgba(hue, .18)` over `--surface`, as
  required; the base article colours score 4.6–5.7:1 on those blends.

## Data and validation

- `words.details_json` is validated by a **discriminated union on `type`** for the
  app's own word schema, so a noun without an article or a verb without Präteritum
  is rejected with a field-level message.
- **Exactly one main meaning** is enforced by a `superRefine` on the word schema
  (cross-field, so it cannot live on a single meaning).
- `StoredWord` is a type alias (`Word & { id, createdAt, updatedAt, sectionIds }`)
  because `Word` is a union and an interface cannot extend a union.

## AI integration

- **Model ids** are `gemini-3.8-flash`, `gemini-3.7-flash`, `gemini-3.6-flash`,
  `gemini-3.5-flash`, `gemini-3.5-flash-lite`, defined once in `shared/models.ts`.
- The **wire schema for Gemini is flat** (one `details` object with every
  type-specific field nullable) instead of a discriminated union, because Gemini's
  `responseSchema` only understands plain JSON Schema and has no `oneOf`. Strictness
  is preserved: `aiResponseSchema.parse()` runs the same per-type refinements, so a
  malformed answer still fails validation and surfaces the spec's
  "The AI answer was malformed" error.
- `geminiResponseSchema()` derives that JSON Schema from the Zod schema with
  `z.toJSONSchema()`, then normalises it for Gemini: `type: [T, "null"]` becomes
  `nullable: true`, and `additionalProperties` / `default` / `$schema` are dropped.
- The `Settings` types live in `@wortschatz/shared/settings` (no Zod import) so
  the app shell can read `DEFAULT_SETTINGS` without pulling Zod into the initial
  bundle (~25 kB gzip).

## Worker, D1 and testing

- **Migrations in tests**: `vitest-pool-workers` does *not* auto-apply D1
  migrations, so `vitest.worker.config.ts` reads them on the Node side with
  `readD1Migrations('./migrations')`, passes them in as a `MIGRATIONS` binding,
  and `apps/worker/tests/setup.ts` calls `applyD1Migrations(env.DB, env.MIGRATIONS)`
  in a `beforeAll`. The `ProvidedEnv` augmentation lives in
  `apps/worker/tests/env.d.ts`.
- `apps/worker/tsconfig.json` adds `@cloudflare/vitest-pool-workers` to `types`
  so the ambient `cloudflare:test` module resolves for `tsc --noEmit`.
- **Transactional account deletion** uses one `db.batch([...])` (D1 batches are
  implicit transactions). Drizzle's `BatchItem` only accepts query builders, not
  raw `sql` templates, so FTS cleanup is expressed as
  `db.delete(wordsFts).where(inArray(...))` against a shadow Drizzle table for
  `words_fts`. An empty word list still needs a statement, so it falls back to
  a filter id that can never match.
- `words_fts` gets a Drizzle table definition purely to generate SQL — it is a
  virtual table, never inserted into directly.
