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

- **Model ids** are `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.7-flash`,
  `gemini-3.6-flash`, `gemini-3.5-flash`, `gemini-3.5-flash-lite`, defined once
  in `shared/models.ts`. The default is `gemini-3.5-flash-lite`.
- The **wire schema for Gemini is flat** (one `details` object with every
  type-specific field nullable) instead of a discriminated union, because Gemini's
  `responseSchema` only understands plain JSON Schema and has no `oneOf`. Strictness
  is preserved: `aiResponseSchema.parse()` runs the same per-type refinements, so a
  malformed answer still fails validation and surfaces the spec's
  "The AI answer was malformed" error.
- `geminiResponseSchema()` derives that JSON Schema from the Zod schema with
  `z.toJSONSchema()`, then normalises it for Gemini: `type: [T, "null"]` and
  `anyOf: [T, { type: "null" }]` unions become `nullable: true`, and
  `additionalProperties` / `default` / `$schema` / `minItems` / `maxItems` are
  dropped. The last two are dropped because the API answers `400
INVALID_ARGUMENT` once arrays nest three deep (words → meanings →
  examples); the Zod parse afterwards still enforces the real limits.
- The `Settings` types live in `@wortschatz/shared/settings` (no Zod import) so
  the app shell can read `DEFAULT_SETTINGS` without pulling Zod into the initial
  bundle (~25 kB gzip).

## Worker, D1 and testing

- **Migrations in tests**: `vitest-pool-workers` does _not_ auto-apply D1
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

## Catalogue and words (API)

- **Search semantics**: `GET /api/words?q=` runs an FTS5 `MATCH` built by
  `toFtsLemmaQuery()` — punctuation is stripped, tokens are ANDed, the last
  token gets a `*` so "bahn" finds "Bahnhof", and every token is scoped to the
  lemma column, so only the word title matches (meanings and examples never
  produce hits). A query with no letters or digits at all matches nothing.
  In-memory lists (Learn, Quiz, verb groups) keep the client-side substring
  behaviour of `matchesFilters()`, title-only as well.
- **One action endpoint**: `POST /api/words/actions` accepts the union of
  `sectionWordsActionSchema` (the section detail page) and
  `bulkWordsActionSchema` (the Library select-mode bar), so the worker has a
  single place to enforce section ownership.
- **Bulk actions drop foreign word ids** instead of returning 404: a select-mode
  action may race with a delete, and never writing another account's row matters
  more than reporting the discrepancy. The integration test asserts the other
  account's word is untouched.
- **Deleting a category or a section never deletes words** — only `section_words`
  links. Words belong to the library, folders are a view over it.
- **Pagination is an offset cursor** (`cursor` = decimal offset, `limit + 1`
  lookahead) with `id` as a tiebreaker in every `ORDER BY`, so a page boundary is
  stable for a fixed sort. Keyset cursors would have needed three different
  encodings for the three sort orders.
- **`shared/src/requests.ts`** holds the wire-format schemas (pagination, list
  query, word actions) while `shared/src/schemas.ts` holds stored entities;
  both are re-exported from the barrel so callers still import from
  `@wortschatz/shared`.

## Seed data

- `npm run seed` runs `wrangler d1 migrations apply --local`, writes a temporary
  SQL file and applies it with `wrangler d1 execute --local --file`, then removes
  the file. Ids are stable (`seed_user`, `seed_cat_1`, …) and the script starts
  by deleting those rows, so re-seeding replaces the demo account instead of
  duplicating it.
- The demo account is 3 categories, 6 sections and 12 words (13 meanings —
  `gehen` has two — 26 examples, 13 section links, `der Bahnhof` in two sections)
  covering all six word types, the four articles and CEFR A1–B2.

## API slice and session gate (web)

- **One RTK Query slice, no ad-hoc fetch**: `features/api/apiSlice.ts` owns the
  `/api` base url, the `X-Requested-With` CSRF header and every cache tag, so
  invalidation rules live next to the endpoint definitions instead of at each
  call site. The base url comes from `VITE_API_BASE ?? '/api'` — same-origin in
  production, absolute in tests, because node's `Request` cannot resolve a
  relative url against jsdom's `location`.
- **React is pinned at the root too**: `@testing-library/react` pulls `react`
  in as an auto-installed peer, which npm resolved to 19 while `apps/web`
  wanted 18 — two copies, and every rendered element failed with "A React
  Element from an older version of React was rendered". Declaring `react` and
  `react-dom` in the root `devDependencies` lets npm dedupe to a single 18.3.1.
- **Test environments are split by file extension**: `.test.tsx` files run under
  `vitest.web.config` (jsdom, Testing Library) and `.test.ts` files under
  `vitest.unit.config` (node). The jsdom shim in `apps/web/src/test/setup.ts`
  drops the `signal` when `Request` is constructed, because jsdom's
  `AbortController` and node's `Request` disagree; store/network tests never
  need that, so they stay in the plain node environment.
- **Node 26 has no `localStorage`** without `--localstorage-file`, and jsdom
  does not replace it here, so the web test setup installs an in-memory
  `Storage`. `settingsSlice` already catches storage failures, so production
  behaviour is unchanged.
- **`SessionGate` wraps the router**: a 401 from `GET /api/me` renders the
  profile picker (list, tap-to-login, create form), any other failure renders a
  retry screen, and only a resolved session mounts `AppRouter`.
- **Settings sync is adopt-then-push**: `SettingsSync` reads the account's
  settings once per profile into a `serverJson` ref, and the debounced
  `SettingsPush` mounts only after that happens. Without the split, the first
  local-change effect would run in the same commit as the adoption effect, with
  the pre-adoption values, and would immediately overwrite the server.

## Library (web)

- **The URL owns the filters**: `type`, `article`, `known`, `important`, `cefr`,
  `multi`, `q` and `sort` are parsed with `listQuerySchema`, so a filtered
  Library view is bookmarkable and the back button behaves. Invalid values fall
  back to the neutral default instead of throwing. The search box commits after
  a 250 ms debounce with `replace: true`, so typing does not fill the history.
- **Switching scope keeps the filters** — category and section chips carry
  `location.search` with them. Scope answers "where am I looking", filters
  answer "what am I looking for"; resetting one on the other was the obvious
  footgun.
- **Pagination accumulates locally**: `useWordPages` keys the page state on the
  filters, resets to page one when they change or after a bulk action, and
  de-duplicates on `id` when appending. `limit` is 50, matching the worker's
  default page size.
- **Bulk actions go through `POST /api/words/actions`**: Star/Unstar/Known/
  Learning use the flag actions, Move uses `move` (which replaces the section
  links), and Delete uses `deleteAll` behind a Radix dialog — never the native
  `confirm()`. The Library is not section-scoped, so `smartDelete`/`removeFromSection`
  do not apply here.
- **Select mode is a fixed bar** (z-50, above the bottom nav) rather than a
  toolbar in the page, because it also has to hold the Move and Delete dialogs.
- **Category colour dots use the `data-cat` attribute + `var(--cat)`**, the same
  mechanism the tokens file already defines, instead of eight duplicated Tailwind
  classes.
- **Word cards are not links yet**: opening a word belongs with the editor, and a
  card that looks tappable but only renders a list would be a dead affordance.
  The star and the known toggle are live, so the card already does real work.

## Word editor (web)

- **The client validates with the worker's own schema**: `validate()` runs
  `wordSchema.safeParse` and keys each issue by its path
  (`meanings.0.examples`), so a field can look up its own message and the same
  wording appears whether the mistake was caught here or at the API.
- **A brand-new draft is deliberately invalid** — empty lemma, plural and
  examples — because `Save` should surface the real messages instead of
  accepting a half-filled form. Nothing is POSTed until the draft passes.
- **Switching word type rebuilds the draft** (`changeType`) rather than
  assigning `details`: `Word` is a discriminated union, so the new `details`
  and the old `type` cannot be made to agree by a partial patch. Identity
  fields (lemma, star, status, meanings) are carried over.
- **`patch()` carries a `WordPatch`** — `{ [K in keyof Word]?: Word[K] }` — the
  distributed `Partial<Word>` cannot express "any variant's `details`".
- **Save and Cancel return to wherever you came from** (`location.state.from`,
  defaulting to `/library`), which keeps the Library's filters intact. The word
  card passes that state when it links to the editor.
- **Word cards became links only now**, completing the note from the Library
  section: a link to an editor that did not exist would have been a dead
  affordance.
- **Deleting a word needs a Radix alertdialog**, like every other destructive
  confirmation; the native `confirm()` is never used.
- **`components/ui/FormField.tsx` and `Toggle.tsx`** are shared by the filter
  sheet and the editor so label/description/`aria-invalid` wiring exists once.

## Categories, sections and settings (web)

- **A dedicated `/categories` screen, not a modal**: renaming, recolouring and
  editing sections of several categories in a row is a batch job, and a
  dialog would have forced the library behind it to close between each edit.
  It is reachable from a dashed `Manage` chip in the Library scope rail and
  from Settings → Your data.
- **Inline editing everywhere**: category and section names are edited in
  place (Enter/blur commits, Escape restores) because every one of them is a
  single field — a form-per-item would triple the clicks for no gain.
- **Colour is written on click, not on save**: the eight swatches call
  `updateCategory` immediately, so the rail's dots and the library's chips
  stay in sync with nothing to forget.
- **`components/ui/ConfirmDialog.tsx`**: the destructive confirmation used by
  word deletion, bulk deletion, category/section deletion and account actions
  is now one component with `role="alertdialog"` — the ad-hoc copies in
  `SelectBar` and `WordEditorPage` were removed rather than kept in parallel.
- **Settings writes stay debounced server-side**: the page only dispatches to
  `settingsSlice`; `SettingsPush` in `SessionGate` already PUTs `/me` after
  400 ms, so there is no second save path to keep in step. The test mounts
  `SessionGate` for exactly that reason.
- **Navigation order and visibility are saved by stable id**: the sidebar and
  bottom bar read one `navOrder` plus `hiddenNavItems`, so both surfaces always
  agree. Hidden destinations stay in the order (showing one returns it to its
  old slot) and unknown ids in old settings are ignored. The settings list
  stays reachable from the quick menu even when every destination is hidden;
  in that case the phone bottom bar disappears instead of leaving an empty
  strip.
- **Account deletion is gated by typing the profile name** — the field stays
  disabled until it matches exactly, so a stray click cannot reach the
  confirmation, and the confirmation itself names what is lost.

## Gemini integration (worker + web)

- **One stateless `POST /api/ai`**: the body is the shared `aiRequestSchema`,
  which declares which fields each task actually needs, so an empty request
  fails at validation instead of in the model. The response is `AiWord[]`, not
  `Word[]`, so the browser still sees `needsReview`/`reviewNote` and can show
  the model's own caveat before anything is written.
- **Keys never leave the worker**: `runGemini` reads the
  comma/semicolon/whitespace-separated `GEMINI_API_KEYS` secret and ignores
  duplicates. The instant bubble uses one key per request; batched bulk work and
  selection explanations may fail over across keys on quota or auth failures. A
  hung call is aborted at its task budget so it cannot pin the isolate. There is
  deliberately no model-wide circuit and no cross-request key health: a key that
  returned quota is still attempted on the next request instead of being skipped
  for a cooldown. The key never leaves the worker — not in a log, not in an
  error, not in the response.
- **The instant bubble is a wrapping key queue.** Every `persian_only` request
  carries an incrementing `keyOffset`. The worker sends it to exactly one key at
  `keyOffset % keyCount` and reports that key's slot. There is no hedge, no second
  key and no model fallback: a quota, auth, timeout or network error is shown
  as-is, and Retry is the next request, which takes the next key. After the last
  key the queue wraps to the first, so every configured key is used evenly and
  no remembered failure can strand one. Because one attempt is now the whole
  request, it owns the full 10 s budget; the old 4 s clock belonged to the
  hedged path and aborted cold model starts just before they answered.
- **Other tasks keep their rotation.** Bulk `generate` pins each batch to its own
  slot in fixed round-robin order. Selection explanations may hedge and walk a
  capped rotation; prefetch walks its own capped rotation. Those caps are
  per-request attempt limits, not key blacklists: the next request starts its
  rotation fresh and may try the same keys again. A failure is disclosed through
  the `slot` list and the upstream message, never converted into an "all keys
  exhausted" claim.
- **A 429 is not proof that every key or model is exhausted.** Google returns
  429/RESOURCE_EXHAUSTED for a per-minute rate limit, a project quota, billing
  or location restrictions, and other causes. AI Studio can show no daily quota
  used while a request is still throttled for the minute or by its project. The
  app therefore reports the upstream error for the key that hit it, plus the
  slots actually attempted; it never infers exhaustion from a cooldown or from
  one failed request.
- **Background prefetch is deliberately stingy.** Prefetch has its own
  rate-limit bucket, starts at most one batch every ten seconds, keeps one batch
  in flight, tries at most two keys per batch, and never uses the stable
  fallback. It has no client-side quota cooldown, so a failed batch is retried
  on a later tick instead of being suppressed; the ten-second interval and the
  single in-flight batch keep it from draining the keys the reader is about to
  tap.
- **Stable-model fallback is for non-bubble tasks.** A server outage, timeout or
  network failure on a background or structured task may retry once on Gemini
  3.5 Flash. Quota and validation errors are not retried, because another model
  cannot fix them. The instant bubble and prefetch never switch models behind
  the reader's back.
- **The instant bubble translates the tapped text, not its neighbours.** The
  client sends the exact surface form of the selection and the tapped line; it
  no longer recombines a separable verb or guesses a particle before the
  request. The model decides from that line whether the form is a separable
  verb with a stranded prefix, a verb with a fixed preposition, a reflexive
  form, a phrase or an idiom. The prompt forbids including objects, adverbs or
  other sentence words that are not part of the selection, so tapping "fange"
  in "Ich fange mit dem Training an" explains that verb in that line without
  borrowing the meaning of "Training" or translating the whole clause. It also
  says explicitly that a stranded separable prefix or a fixed preposition
  belongs to the selection's meaning even when it is a separate word, so the
  model translates "anfangen", not bare "fangen", and "sich freuen auf", not
  bare "sich freuen".
  Background prefetch plans the same surface forms and caches each answer under
  the tapped surface, carrying the recognised unit alongside it, so the warmed
  answer is the one the tap requests. Queue rows store the recognised unit from
  the instant answer (`persianLemma`); older rows keep the tap-time
  `infinitive`/`particle` hints for display and fallback. The queue keeps the
  tapped word as its own row and adds the recognised unit (`Angst vor`,
  `anfangen`) as a separate row, so the learner can save the word and the
  phrase independently. Every word of the phrase is highlighted in the
  subtitle line, tapping a phrase word adds that word (the phrase row is
  deduped), and removing the last constituent word removes the phrase row too.
  Word and phrase rows dedupe by their exact label, not by phrase membership.
  Without a recognised unit the word row falls back to the surface. The
  instant prompt resolves the unit from any of its member words, including a
  preposition or particle (`vor` in "Angst vor Hunden", `auf` in "Ich warte
  auf den Bus", `an` in "Ich fange morgen an"). The bubble's "Full meaning"
  button opens the full entry for that same recognised unit, so "fange" in
  "Ich fange morgen an" opens "anfangen" rather than the surface form; without
  a recognised unit it opens the tapped selection.
- **Form recognition is always on, and it is not a base-form converter.** There
  is no player setting: instant prompts always include the recognition rules and
  every instant answer carries `lemma` and `formNote`. For a separable verb the
  unit is the full infinitive (`fange … an` → `anfangen`); for a verb with a
  fixed preposition it is the infinitive plus that preposition (`warte` →
  `warten auf`); for a noun it is the noun plus its fixed preposition
  (`Angst vor`); for a fixed expression it is the expression itself. Otherwise
  the model copies the selection exactly: it must not turn `ging` into `gehen`,
  a plural into a singular, or an inflected adjective into its positive, because
  that would erase the meaning the tapped line actually uses. `formNote`
  explains the split, preposition or phrase in Persian and is null only when
  `lemma` equals the selection and no extra form belongs to the meaning. The
  Gemini response schema marks both fields required (but nullable): Gemini only
  enforces required keys, and with them optional the model silently omitted the
  recognised form even though it had resolved it. The prompt gives worked
  separable, fixed-preposition and noun examples, a dependent-word example
  (`vor` in "Angst vor Hunden" resolves to `Angst vor`) and a deliberate
  non-example (`ging` stays `ging`). Queue lookups request the same recognition
  through the internal `formHints` request flag but use the recognised unit on
  the phrase row and the tapped surface on the word row, so queue-only mode
  and a failed model still look up the word that was queued.
- **Instant and queue prompts differ in scope, not in recognition.** The
  instant bubble explains one tapped unit in its line; a queue `generate`
  request builds a full dictionary entry for that unit. Both must recognise
  separable verbs, fixed prepositions and phrases, but only the queue entry
  asks for the full lemma/grammar shape. The request-level `formHints` flag is
  internal to queue lookups now; it selects the queue recognition rule and does
  not exist in `Settings` or the UI.
- **Instant answers get room for thinking and a truthful truncation error.**
  The instant bubble's output budget is 1,024 tokens because thinking tokens
  share the same cap; 400 could cut the JSON off mid-answer. A `MAX_TOKENS`
  finish is reported as "cut off" even when the partial text has no closing
  brace, and the instant message asks for a retry instead of the old "fewer
  words per request" hint, which made no sense for a one-word tap.
- **The bubble model is a preference, not a hard pin**: `persian_only` and
  `persian_batch` default to the lite model, but the player settings can pick
  another offered Gemini model. The client sends the chosen `bubbleModel` with
  the tap and the prefetch batch; the worker validates it like every other task
  and keeps the answer cache keyed by model so a lite answer is never served
  under a stronger choice. A failed bubble reports the chosen model's error; it
  never switches models behind the reader's back.
- **The browser cache is model-aware.** Each saved per-video answer records the
  bubble model that produced it, and a read from another model is a miss. Form
  recognition is part of every answer, so the cache has no hint scope; its
  prefix moved to v6 so entries from the removed setting are not reused. The
  queued-word reuse path carries the same model tag, and background prefetch
  warms the selected model rather than treating an old answer as coverage. If
  the model changes while a bubble is spinning or showing an error, the open
  bubble re-asks automatically; a bubble that already shows a successful answer
  is left alone. Switching models therefore never replays an old answer or
  leaves an old quota message on screen.
- **Errors are mapped once**, in `shared/mapGeminiError`, and reused by both
  sides: upstream status when Gemini gave one, else 502, with 429 reserved for
  quota and our own throttle. The messages are the spec's, byte for byte.
- **The rate limiter is isolate memory on purpose**: the worker has no durable
  state, so eight AI calls per minute per address is a soft guard against a
  runaway UI loop, not a billing control. It exists so the `rate_limited`
  message has something honest behind it.
- **`responseSchema` is derived from the Zod schema** via `geminiResponseSchema`
  rather than written twice, and the answer is re-validated with
  `aiResponseSchema` afterwards — the schema handed to the model is a
  convenience, the parse is the guarantee.
- **Two entry points, one dialog**: the Library's _Add with AI_ runs the
  `generate` task over a list and saves every result; the editor's _Generate
  this entry_ runs `regenerate` with the chosen type and replaces the whole
  draft. Both go through `AiDialog` so the review step is never skipped.
- **Draft plumbing moved to stay readable**: `WordPatch` now lives in
  `editorState.ts`, and the Grammar/Meanings cards export their own section
  wrappers — the split keeps every source file under the 250-line ceiling
  instead of shaving a line here and there.
- **Speaking practice is one more task, not a second provider.** `speak_review`
  uses the same `POST /api/ai`, the same key rotation and the same
  `generateContent` path as the text examiner. The recording travels as an
  inline audio part next to the task text; no Live API, no Azure, no second
  key. The request body cap rises to 4.5 MB and the Gemini timeout to 120 s so
  a four-minute presentation still fits.
- **Recordings are transient.** The browser keeps the take in memory only to
  play it back before sending; nothing is uploaded until _Check my speaking_,
  and neither the worker nor the database stores the audio. The UI says so
  beside the recorder.
- **The transcript is evidence, not a rewrite.** The model is told to keep
  slips, repetitions and fillers, so every quoted finding can be checked
  against what was actually said. The response salvages individual findings
  and reports rejected positions, exactly like the text review.
- **Pronunciation feedback stays qualitative.** Gemini can describe audible
  sounds, stress, intonation and rhythm, but it cannot produce a certified
  phoneme score. The prompt forbids invented measurements, and every result
  carries a permanent note that this is AI practice, not an official exam
  assessment.
- **Schreiben and Sprechen share one page.** Text Check keeps its history and
  prompt generator in the Schreiben tab; the Sprechen tab is a separate
  component with its own recorder and result view. Two skill tabs beat a
  ninth navigation item, and the shared exam level/provider controls stay
  familiar.

## Learn, Quiz and Verb groups (web)

- **The deck lives in the page, not in the store**: shuffling on every render
  would move cards under the reader, so the order is captured once when the
  word list arrives and only changes on _Shuffle again_. Star and status edits
  patch the local card immediately and fire the bulk action underneath — the
  network is allowed to fail without rewinding the session.
- **Marking a card known advances it**, because a flashcard round is a
  sequence; going back is still available through _Previous_. Actions stay
  disabled until the answer is revealed, so nobody can mark a card they have
  not seen.
- **Space flips, arrows answer**: the key handler ignores inputs and is
  re-registered every render so it always sees the current card.
- **Quizzes are built once per round**, when the mode is chosen, rather than
  from a live query — a refetch mid-round would otherwise reshuffle the
  questions. Rounds are capped at ten and modes with no source material are
  rendered disabled with the reason spelled out.
- **Every distractor is real**: articles come from `ARTICLES` and verb answers
  from the other verbs' actual preposition/case pairs via the shared builders,
  so a wrong option is never nonsense.
- **Verb groups sort by frequency first**, then alphabetically, so the common
  patterns (`auf + Akkusativ`, `für + Akkusativ`) sit at the top instead of
  being alphabetical noise; each group links straight to the word editor.
- **`test/words.ts` holds the fixtures** (a noun and a verb with and without a
  preposition) so the three practice screens test the same data shape the API
  actually returns.

## Import and export (final phase)

- **The backup is the whole library, the CSV is one row per word.**
  `GET /api/export?scope=…` returns the nested `wortschatz-export` document —
  a folder tree plus the words that live outside it — so a restore is a real
  transfer between profiles; the spreadsheet is the same document flattened by
  `wrapperToCsv`. `GET /api/backup` still serves the original flat
  `wortschatz-export/v1` for files people already downloaded, and
  `POST /api/backup {mode:'replace'}` still performs the legacy replace.
- **Settings stay out of the file.** A backup describes what you know, not how
  you like your interface; carrying a theme or a default model across
  profiles would silently overwrite the reader's own preferences.
- **Merge is by identity, replace is by wipe.** During a merge a category is
  matched on its name and a section on `categoryId + name`, so the same travel
  vocabulary filed in both profiles lands in one place instead of two;
  words are matched on `type + lowercased lemma` and skipped, counted rather
  than silently deduped. Replace deletes everything first through the same
  repositories the app uses, so there is one definition of "delete" in the
  codebase.
- **Identity is stripped on the way in, not trusted on the way out.** Ids in
  the file group the copies of one word and re-link it to its sections, but
  everything written gets a fresh row, so a pasted file can never overwrite
  somebody else's record.
- **A word's file identity is its stored id, not its lemma.** The exporter
  writes each word's `id`, so a restore can tell two words that share a lemma
  apart while still folding the copies a multi-section word has into one word
  with every placement. Older files without ids fall back to the entry's full
  content. The backup count uses the same identity, so a word filed in three
  sections counts once.
- **Three ways in, one review screen.** The pasted Gemini answer, the word
  list routed through `generate`, and the backup file all end in the same
  `ReviewScreen` — the reader presses one button, sees exactly what will be
  written, and nothing is saved before they do. The word list goes through the
  model because `wordSchema` demands real Persian content, and inventing it
  client-side would defeat the point of the phase.
- **`ReviewScreen` owns its success card** and asks the panel to drop the raw
  input afterwards (`onImported`) rather than unmounting itself; "Import more"
  is what finally clears the review (`onReset`). Clearing on save would leave
  the reader staring at an empty textarea with no confirmation.
- **The import methods are Radix tabs** because all three panels are short
  and mutually exclusive, and inactive tabs stay out of the way without a
  back-and-forth of route changes. Activation happens on pointer-down, which
  the tests reproduce explicitly.
- **Two formats, one reader.** `parseImportInput` decides by `format`: a
  document that declares `wortschatz-export` is read as the nested wrapper,
  anything else is read as the flat v1 backup through `importInputFromLegacy`.
  One parsing entry point means both files reach the same review screen and
  the same duplicate rules, instead of two code paths that drift.
- **The nested wrapper keeps folders and words apart.** Categories hold their
  sections and their words; `words` holds only what has no section, so a flat
  library round-trips losslessly. A scope request (`library`, `category`,
  `section`, `selection`) is flattened into that shape and labelled
  `scope: 'backup'` or `'selection'`, so a reader can tell a full transfer
  from a handful of words at a glance.
- **`POST /api/import/commit` is one `db.batch`.** Categories, sections and
  words are built as statements in a single batch (an implicit transaction in
  D1), so a failed import cannot leave half a folder behind. The choices are
  `add | skip | keepBoth | replace | linkOnly`, and an id that belongs to
  another account comes back as 404 rather than being silently dropped.
- **Restore is wipe + replay.** `POST /api/import/restore` clears the library
  and then runs the very same commit path, so "replace" and "merge" cannot
  disagree about what a word looks like. The legacy replace stays on
  `POST /api/backup` because it was already specified there.
- **Duplicates start on Skip.** Every row is checked, but a row the library
  already owns defaults to `choice: 'skip'`; the sticky bar counts only rows
  that are checked _and_ not skipping, and the header says
  "N of M words will be imported" so the number is visible before the click.
- **The export dialog downloads on the client.** The wrapper is fetched once
  and turned into a Blob (`exportBody` → `saveFile`), because switching
  between JSON and CSV must not round-trip through the server again — and
  because a plain `<a download>` cannot show what was written or report the
  failure.
- **Restore needs the word `REPLACE` typed** (`TypeToConfirmDialog`), the same
  discipline Settings already uses for deleting a profile; an accidental click
  on a destructive button is the one failure mode a confirm dialog alone does
  not cover.
- **Copy AI prompt uses the app's own prompt.** The button copies
  `fullPrompt('generate', …)` with a `{{PASTE YOUR WORDS HERE}}` slot, so
  someone who prefers another model starts from the identical instructions,
  including the Persian and German rules. The async clipboard API is tried
  first and a hidden textarea covers the rest.
- **A photo import keeps each word's sentence.** Extraction returns `context`
  next to the word, and the word list panel sends those sentences to
  `generate` as per-word `contexts`. A highlighted finite stem can therefore
  resolve to its full separable infinitive ("gebe … auf" → "aufgeben"), and a
  fixed preposition keeps its sense ("sich freuen auf" vs "sich freuen über").
  A client-side `normalizeExtractedWord` pass repeats the separable resolution
  when the model ignores the instruction, while context-free word lists keep
  the old request shape.
- **Radix hides a toast behind an open dialog.** `aria-hidden` on everything
  outside a modal puts the confirmation out of the accessibility tree, so the
  preview dialog confirms on the button itself and the toast waits until the
  dialog is gone.
- **Playwright runs against both dev servers.** Two `webServer` entries wait
  on `/api/health` and on Vite, so a cold start cannot race the first request;
  the smoke test signs in at 390×844, reaches the import screen, copies the
  prompt and writes `docs/screenshots` at 390×844 and 1440×900.

## UI fixes (card, layout, selection, PWA)

- **The phone header keeps "New word" as an icon.** The brief listed only
  Select and the overflow menu, but dropping the add button would have
  removed the fastest way to write a word on a phone; it sits beside Select
  as a 44px icon with an `aria-label`, and the label returns at 480px.
- **`ReviewRow` keeps its own inline editor.** It is the one surface where
  meanings are edited in place with a "Main meaning" input, so showing
  `MeaningsList` underneath would print every meaning twice. The card, the
  Learn card and the verb groups are where the full list belongs.
- **Verb groups expose their text but not the meanings list.** `VerbPrepSource`
  carries a lemma, a preposition and examples only, so it is marked
  `data-selectable` for the toolbar and left out of `MeaningsList`.
- **Regenerate merges; derive creates.** Regenerating keeps `cefrLevel`,
  `isImportant`, `knownStatus` and `notes` and rewrites the content, because
  those are the reader's own marks. "Create noun from this verb" writes a new
  word with nothing linking it to the source: the pair is a convenience, not
  a data relationship, and a hidden link would be a lie.
- **The article is stripped only when something follows it.** The shared
  transform (and `0002_strip_noun_articles.sql`, the same rule in SQL) matches
  `der|die|das` plus whitespace, so `der Tisch` becomes `Tisch` while a lemma
  that _is_ `das`, and a verb called `der`, survive untouched. The article
  never disappears: it stays in `details.json` and in the badge.
- **Every article colour goes through `articleClass`.** The light theme's base
  `--der/--die/--das` fail AA on white (4.08 / 3.65 / 2.72), so text, badges
  and the card's left rule all use the `*-strong` variants (6.22 / 5.94 /
  5.66), and the class names are written out literally so Tailwind sees them.
- **`--bottom-nav-h` is one number for the phone chrome.** It is
  `calc(64px + env(safe-area-inset-bottom))` and drives the bar's height, the
  content's bottom padding and the `above-nav` offset the sticky bars use, so
  the three can never drift apart. The bar is a plain fixed element outside
  any animated wrapper, which is why its bottom edge stays on `innerHeight` at
  every scroll position.
- **The selection toolbar asks about a selection, not a passage.** Only text
  inside `[data-selectable]` counts, capped at 200 non-space characters, and
  the surrounding sentence travels along as `context` so the model explains
  the word rather than the room it is in. It steps aside on scroll, Escape,
  an outside tap or a collapsed selection, and it cancels `contextmenu` inside
  marked blocks so the native menu does not compete with it.
- **"Save to section" saves into the section you are reading.** The toolbar
  picks the section from the route (`/library/section/:sectionId`) and passes
  it to the dialog; outside a section the same button lands the word in the
  library, which is what an empty section list has always meant.
- **The icons are generated, not hand-drawn.** `scripts/icons.mjs` rasterises
  the sidebar's own mark through the Playwright browser into `public/icons`
  and writes `manifest.webmanifest` beside it, so the favicon, the 192/512
  icons and the maskable variants can never disagree with the app. Re-run it
  with `npm run icons`; `CHROMIUM_PATH` selects a system browser when
  Playwright's own Chromium is not installed.
- **The mark is the native app's, a rounded square, never a circle.** The
  open-book mark was replaced by `gvm-nativ`'s flowing cursive w: `LogoMark`
  uses `rx="15"` on its 60px plate with a white stroke, and the generated
  rounded icons reuse the native floating splash tile exactly as drawn
  (48px plate inset 8, `rx="16"`, w at 55%). The tile is a diagonal
  gradient — `--accent` to `--accent-strong` in-app, the fixed five-stop
  brand gradient (`#5549e8` → `#7c3aed`) in the static icons. The w is drawn
  at the native scale for each surface (55% floating tile, 68% full-bleed
  launcher/`apple-touch-icon.png`, which is edge-to-edge because iOS supplies
  its own corner radius), so its terminals clear every system mask.
- **The maskable icons are full-bleed, not padded.** Android applies its own
  mask (circle, squircle or rounded square), so `maskable-384.png` and
  `maskable-512.png` fill the tile with the native adaptive-foreground
  artwork — the 62% glyph keeps every stroke inside the safe circle.
  The same artwork therefore survives any launcher mask without a ring of
  background-coloured padding.
- **`theme_color` follows the light background** (`#f6f4ef`), matching the
  `<meta name="theme-color">` the page already ships rather than the accent,
  so the installed window and the browser chrome agree.
- **The Android splash shows a large mark and no name.** Chrome builds the
  installed splash from the full-bleed maskable icon, so the tile reads big
  instead of floating as a small circle in padding. The manifest `name` is a
  zero-width space (the field must be non-empty) to suppress the printed name
  under the icon, while `short_name` keeps the launcher labelled "Wortschatz".

## Reading and exam preparation

- **Gutenberg text is cached in D1, not fetched on every chapter open.** One
  reader's first open downloads the plain-text file, strips the Project
  Gutenberg header/footer and splits it into chapters; every later open reads
  D1. The shelf still works when Gutenberg is unreachable, which matters more
  than showing the newest file.
- **Book keys are colon-free** (`gutenberg-22367`, `upload-<ulid>`), so a key
  can be a route segment (`/read/:bookKey/:chapterIndex`) without escaping.
  Uploaded keys are unique per import and their chapters are private to the
  importing account; deleting the last shelf row deletes those chapters.
- **The curated catalogue is small on purpose.** The ids are stable, the
  levels are honest approximations ("classics are harder than their length
  suggests"), and adding a book by Gutenberg id/URL covers everything else
  without pretending to be a complete catalogue.
- **Reader progress and highlights live on the server.** Typography and theme
  are device preferences and stay in `localStorage`, but the resume point and
  every highlight belong to the account, so a phone and a laptop agree.
- **Highlights are anchored inside one paragraph block**, as
  `(chapterIndex, paragraphIndex, start, end)`. The reader renders each
  paragraph as plain text plus `<mark>` runs; overlapping ranges are clipped
  rather than rejected, and scrolling never shifts a highlight.
- **The book selection toolbar is separate from the library toolbar.** Library
  highlights are local and keyed by DOM block; book highlights are server rows
  with paragraph coordinates, and a book passage may be a whole sentence (up to
  3,000 characters) rather than the 200-character word lookup. The reader
  therefore marks passages with `data-book-paragraph`, not `data-selectable`,
  and owns its translate/highlight/colour toolbar.
- **Translation is a task, not a second AI dialog.** `translate_text` returns
  one validated `{ translation, note }` object; notes are only for idioms,
  ambiguity, old-fashioned expressions and cultural references, so the reader
  stays a reader instead of turning into a dictionary page.
- **Exam guides and question packs are stored as validated JSON rows**, like
  grammar explanations. Reopening a saved guide or pack costs no Gemini call,
  and one malformed theme/question is reported by position while every valid
  sibling is kept.
- **Exam material never claims to be official.** The prompt, the disclaimer
  field, the guide header and every question view say it is AI-generated
  practice based on typical topic areas; no copied exam questions.
- **Exams is a Learn tab, not a ninth bottom-nav item.** Exam practice is a
  way to study and belongs beside Practice, Quiz and Verbs; `Read` is the only
  new destination because it is a full reading surface. The bottom bar ends up
  with eight items instead of nine.

## Appearance and theming

- **Theme is two independent axes: a neutral pack and an accent.** The pack
  (`warm`, `cool`, `forest`, `blush`, `mono`) owns backgrounds, surfaces,
  borders and text; the accent owns buttons, links, focus rings and active
  navigation. Any pack works with any accent in light or dark, so the matrix
  is 5 × 10 × 2 instead of a drawer full of one-off themes.
- **Presets are shortcuts, not a separate type.** A preset such as Midnight is
  just a tuple of pack, accent, background, card style and corner language.
  The settings page detects it by comparing those values, so tweaking any knob
  simply leaves preset mode without losing the choices already made.
- **Appearance lives in one CSS attribute contract.** `useAppearance` writes
  `data-theme`, `data-theme-pack`, `data-accent`, `data-density`,
  `data-corners`, `data-font-scale`, `data-font`, `data-content-font`,
  `data-font-weight`, `data-content-weight`, `data-text-size`,
  `data-bg-style`, `data-card-style` and `data-motion` on `<html>`;
  `tokens.css` and `components.css` do the rest. Components never branch on
  settings, which keeps pages cheap to render and makes every page themeable
  at once.
- **The player chrome is themed separately from the app.** `playerTheme` writes
  `data-player-theme` only on the Watch player shell, where `tokens.css`
  overrides surfaces, text, borders and the accent's soft/strong shades. `app`
  writes no attribute; the accent hue and the black picture frame stay put, so
  a dark control deck can sit inside a light workspace without changing the
  rest of the interface.
- **The interface and the learning content have separate voices.** `fontFamily`
  and `fontWeight` drive chrome; `contentFontFamily` and `contentFontWeight`
  drive cards, reader text and other study surfaces. A serif learning face
  therefore never leaks into settings, dialogs or navigation, which keep
  `data-surface="ui"` typography even inside a `.card`.
- **Typefaces are self-hosted variable fonts switched by one attribute.**
  Inter, Manrope, Space Grotesk, DM Sans, Figtree, Outfit, Plus Jakarta Sans,
  Nunito, Lora and Source Serif 4 ship with the bundle, so choosing a typeface
  is a single `data-font` or `data-content-font` change with no network
  request, no flash of fallback text and no dependency on a font CDN. `system`
  opts back into the platform UI font.
- **Text size and layout scale are independent.** `textSize` multiplies the
  `--text-*` tokens only, so type grows without stretching controls, while
  `fontScale` scales spacing and chrome. That lets a dense desktop layout use
  larger reading type without turning the whole interface into a tablet.
- **Backgrounds are animated by CSS, not by React.** Grid and dots pan their
  background position, sunset and aurora drift and rotate their gradient
  layers, and each treatment lives on a single fixed `body::before` sheet. The
  page itself stays still, so scrolling costs nothing and every background is
  visible behind translucent cards.
- **A custom accent is a hex, and its shades are derived.** `--accent-soft`
  and `--accent-strong` are mixed from the picked colour with `color-mix`, and
  the hook chooses white or near-black text with a luminance check, so a pale
  yellow and a deep navy both stay readable.
- **Interface scale is a root font-size multiplier.** Text tokens and Tailwind
  spacing are rem-based, so one number scales type and rhythm together while
  the phone bottom bar keeps its fixed 64px height.
- **Every new appearance key is defaulted in both the Zod schema and
  `normalizeSettings`.** Old clients, old DB rows and old backups that only
  know `theme` still validate and land on the current default look.
- **Reduced motion is a setting, not only an OS preference.** The CSS contract
  also honours `prefers-reduced-motion`, so the app reacts to both the user's
  explicit choice and the device.

## Watch player: local files and subtitle sync (web)

- **Local files are remembered, never uploaded.** Picking a video and its
  subtitle file stores only a small record on the device
  (`localLibrary.ts`, localStorage): the file's name/size/date identity, the
  parsed subtitle cues, the resume position and timestamps. No bytes leave
  the browser and nothing is copied — the corpus of "uploads" in the API
  sense stays empty.
- **A browser cannot reopen a file from a stored path, so remembering splits
  in two** (`localFileAccess.ts`). Where the File System Access picker
  exists (Chromium), the pick goes through `showOpenFilePicker` and the
  returned handle is kept in IndexedDB; replay asks for read permission on
  the reader's Play click and reads the file straight from disk. Everywhere
  else the record above is what survives, and replay asks the reader to pick
  the same file once more — name and size are checked against the record,
  and the remembered subtitles, sync offset and resume point come back with
  it either way.
- **The subtitle track is part of the memory, not the video.** Cues are
  parsed once and stored, so a remembered file still shows its subtitles
  after a reload, a moved subtitle file, or a browser that cannot keep the
  video handle. Picking a new subtitle file for the same video replaces the
  remembered track.
- **Sync is a per-video offset, applied to the cues once** (`shiftCues` in
  `lib/captions.ts`, offset in `subtitleOffset.ts`). Positive shows subtitles
  later; the settings sheet nudges by 1s/0.1s or drags a ±120s slider. Shifting
  the cue list itself — instead of offsetting every consumer — keeps the
  overlay, lines, transcript, tap-to-seek and prefetch on one timeline, and
  seeking to a tapped line lands on the moment it is actually spoken.
- **The advanced picker is always a bonus, never a gate.** The video label
  tries `showOpenFilePicker` for the handle, but any failure falls back to
  clicking the plain file input, so selecting a video can never dead-end in a
  browser with a partial File System Access implementation. Picker errors are
  matched by `name`, not `instanceof Error` — browser `DOMException`s (the
  picker's AbortError on cancel) are not Error subclasses, and a cancel must
  stay a silent no-op rather than a failure.
- **The CSP allows `blob:` media, or local playback dies only in production.**
  The Worker’s `media-src 'self' blob:` covers `<video>`/`<audio>` object URLs
  (picked local files and speaking-practice recordings). Without an explicit
  `media-src`, media falls back to `default-src 'self'` and Chrome blocks the
  `blob:` load; Vite dev sends no CSP at all, so the same build played in dev
  and showed a dead, disabled player in production.
- **Local files use the exact same player chrome as YouTube — no native
  controls anywhere.** `UploadPlayer` renders a bare `<video>` (no `controls`
  attribute) driven by the shared `WatchPlayerBar` transport (play/pause,
  seek rail, ±skip, settings, fullscreen) via the same toggle/seek signals
  the embed uses; clicking the picture toggles too. The bar's transport row
  is gated on the callbacks being wired, not on the source being YouTube —
  only the quality picker stays YouTube-only. A file the browser cannot
  decode (MediaError 3/4, e.g. an unsupported codec/container) reports once
  per source and shows a plain-language notice instead of a dead player with
  disabled controls; subtitles still work below it.
- **Subtitle files are decoded by content, not assumed UTF-8.** German `.srt`
  files are still commonly Windows-1252 (or UTF-16); a UTF-8 read silently
  destroys ä/ö/ü/ß. `decodeSubtitleBytes` tries strict UTF-8 first and falls
  back to Windows-1252 (BOMs select UTF-16), so both encodings keep their
  umlauts. Bytes are read via `FileReader.readAsArrayBuffer` because jsdom’s
  Blob has no `arrayBuffer()`.
- **Both players share one laptop keyboard map.** `WatchPlayerBar` owns the
  shortcuts (Space/K, ←/→ or J/L seek by the configured step, ↑/↓ volume,
  M mute, F fullscreen, Esc out of fullscreen, 0–9 tenth jumps) behind one
  ref-driven listener, so
  the embed and local files behave identically, fullscreen included. Typing
  in fields, the seek slider’s native arrows, open dialogs (the fullscreen
  frame is itself a `<dialog>` and is exempted), and the settings sheet are
  left alone. Volume/mute are session-scoped (`playerSession`), like speed
  and quality.
- **Starting local playback is attempted three ways, in decreasing order of
  authority.** On load the player tries to play (autoplay rules may refuse);
  failing that, a center Play button sits on the paused picture; and the
  control strip toggles through a function the player registers, called
  synchronously inside the click handler instead of the embed's
  state→effect nonce hop — engines such as Safari/iOS only honor `play()`
  during the gesture itself, so an effect-scheduled play could silently do
  nothing. (The nonce signal remains as a fallback.) A decode failure shows
  its explanation on the picture itself, not only in a page banner that may
  have scrolled away.
- **The local player's clock is sampled, not event-driven.** `timeupdate`
  fires a few uneven times a second; `UploadPlayer` samples
  `currentTime` ~10×/s via `requestAnimationFrame` while playing (and the
  YouTube poll went 250ms → 100ms), which is what makes the highlighted cue
  sit on the voice instead of trailing it.
