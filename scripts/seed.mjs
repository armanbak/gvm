/**
 * Seeds the local D1 database with the demo account: one user, three categories,
 * six sections and twelve words with meanings, examples and search rows.
 *
 * Runs `wrangler d1 migrations apply` first, so `npm run seed` works on a fresh
 * clone, and it deletes any previous demo rows so re-seeding is idempotent.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { categories, DEMO_USER_ID, DEMO_USER_NAME, sections, seedTime } from './seed-data.mjs'
import { words } from './seed-words.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const wrangler = resolve(root, 'node_modules', '.bin', 'wrangler')
const DATABASE = 'wortschatz'

const q = (value) =>
  value === null || value === undefined ? 'NULL' : `'${String(value).replace(/'/g, "''")}'`
const flag = (value) => (value ? 1 : 0)
const values = (row, columns) => `(${columns.map((column) => q(row[column])).join(', ')})`

const DEFAULT_SETTINGS = JSON.stringify({
  theme: 'system',
  showPersian: true,
  defaultModel: 'gemini-3.8-flash',
  askForProofread: false,
})

function resetStatements() {
  const owner = q(DEMO_USER_ID)
  return [
    `DELETE FROM words_fts WHERE word_id IN (SELECT id FROM words WHERE user_id = ${owner});`,
    `DELETE FROM examples WHERE user_id = ${owner};`,
    `DELETE FROM meanings WHERE user_id = ${owner};`,
    `DELETE FROM section_words WHERE user_id = ${owner};`,
    `DELETE FROM words WHERE user_id = ${owner};`,
    `DELETE FROM sections WHERE user_id = ${owner};`,
    `DELETE FROM categories WHERE user_id = ${owner};`,
    `DELETE FROM users WHERE id = ${owner};`,
  ]
}

function catalogStatements() {
  const now = seedTime(0)
  const lines = [
    `INSERT INTO users (id, name, settings_json, created_at, updated_at)
     VALUES (${q(DEMO_USER_ID)}, ${q(DEMO_USER_NAME)}, ${q(DEFAULT_SETTINGS)}, ${q(now)}, ${q(now)});`,
    `INSERT INTO categories (id, user_id, name, color, sort_order, created_at, updated_at)
     VALUES ${categories
       .map((category, index) =>
         values({ ...category, userId: DEMO_USER_ID, createdAt: seedTime(index), updatedAt: now }, [
           'id',
           'userId',
           'name',
           'color',
           'sortOrder',
           'createdAt',
           'updatedAt',
         ]),
       )
       .join(', ')};`,
    `INSERT INTO sections (id, user_id, category_id, name, sort_order, created_at, updated_at)
     VALUES ${sections
       .map((section, index) =>
         values({ ...section, userId: DEMO_USER_ID, createdAt: seedTime(index), updatedAt: now }, [
           'id',
           'userId',
           'categoryId',
           'name',
           'sortOrder',
           'createdAt',
           'updatedAt',
         ]),
       )
       .join(', ')};`,
  ]
  return lines
}

function wordStatements() {
  const now = seedTime(0)
  const wordsSql = []
  const meaningsSql = []
  const examplesSql = []
  const linksSql = []
  const ftsSql = []
  const linkOrder = new Map()

  words.forEach((word, wordIndex) => {
    const createdAt = seedTime(wordIndex)
    // Migration 0002 keeps the article out of a noun's lemma; the demo data
    // obeys the same rule, or re-seeding would bring the duplication back.
    const lemma = word.type === 'noun' ? word.lemma.replace(/^(der|die|das)\s+/i, '') : word.lemma
    wordsSql.push(
      `INSERT INTO words (id, user_id, type, lemma, is_important, known_status, cefr_level, notes, details_json, created_at, updated_at)
       VALUES ${values(
         {
           id: word.id,
           userId: DEMO_USER_ID,
           type: word.type,
           lemma,
           isImportant: flag(word.isImportant),
           knownStatus: word.knownStatus,
           cefrLevel: word.cefrLevel,
           notes: word.notes ?? null,
           detailsJson: JSON.stringify(word.details),
           createdAt,
           updatedAt: now,
         },
         [
           'id',
           'userId',
           'type',
           'lemma',
           'isImportant',
           'knownStatus',
           'cefrLevel',
           'notes',
           'detailsJson',
           'createdAt',
           'updatedAt',
         ],
       )};`,
    )

    word.meanings.forEach((meaning, meaningIndex) => {
      const meaningId = `${word.id}_m${meaningIndex}`
      meaningsSql.push(
        `INSERT INTO meanings (id, user_id, word_id, is_main, persian, persian_note, german_explanation, preposition, preposition_case, sort_order, created_at, updated_at)
         VALUES ${values(
           {
             id: meaningId,
             userId: DEMO_USER_ID,
             wordId: word.id,
             isMain: flag(meaning.isMain),
             persian: meaning.persian,
             persianNote: meaning.persianNote,
             germanExplanation: meaning.germanExplanation,
             preposition: meaning.preposition,
             prepositionCase: meaning.prepositionCase,
             sortOrder: meaningIndex,
             createdAt,
             updatedAt: now,
           },
           [
             'id',
             'userId',
             'wordId',
             'isMain',
             'persian',
             'persianNote',
             'germanExplanation',
             'preposition',
             'prepositionCase',
             'sortOrder',
             'createdAt',
             'updatedAt',
           ],
         )};`,
      )
      meaning.examples.forEach((example, exampleIndex) => {
        examplesSql.push(
          `INSERT INTO examples (id, user_id, meaning_id, german, persian, sort_order, created_at, updated_at)
           VALUES ${values(
             {
               id: `${meaningId}_e${exampleIndex}`,
               userId: DEMO_USER_ID,
               meaningId,
               german: example.german,
               persian: example.persian,
               sortOrder: exampleIndex,
               createdAt,
               updatedAt: now,
             },
             [
               'id',
               'userId',
               'meaningId',
               'german',
               'persian',
               'sortOrder',
               'createdAt',
               'updatedAt',
             ],
           )};`,
        )
      })
    })

    word.sectionIds.forEach((sectionId) => {
      const order = linkOrder.get(sectionId) ?? 0
      linkOrder.set(sectionId, order + 1)
      linksSql.push(
        `INSERT INTO section_words (section_id, word_id, user_id, sort_order, created_at, updated_at)
         VALUES ${values(
           {
             sectionId,
             wordId: word.id,
             userId: DEMO_USER_ID,
             sortOrder: order,
             createdAt,
             updatedAt: now,
           },
           ['sectionId', 'wordId', 'userId', 'sortOrder', 'createdAt', 'updatedAt'],
         )};`,
      )
    })

    ftsSql.push(
      `INSERT INTO words_fts (word_id, lemma, persian, german, examples)
       VALUES ${values(
         {
           wordId: word.id,
           lemma,
           persian: word.meanings.map((m) => m.persian).join(' '),
           german: word.meanings.map((m) => m.germanExplanation).join(' '),
           examples: word.meanings
             .flatMap((m) => m.examples)
             .map((e) => `${e.german} ${e.persian}`)
             .join(' '),
         },
         ['wordId', 'lemma', 'persian', 'german', 'examples'],
       )};`,
    )
  })

  return [...wordsSql, ...meaningsSql, ...examplesSql, ...linksSql, ...ftsSql]
}

function run(args) {
  execFileSync(wrangler, args, { cwd: root, stdio: 'inherit' })
}

const statements = [...resetStatements(), ...catalogStatements(), ...wordStatements()]
const dir = mkdtempSync(join(tmpdir(), 'wortschatz-seed-'))
const file = join(dir, 'seed.sql')

try {
  writeFileSync(file, `${statements.join('\n')}\n`, 'utf8')
  run(['d1', 'migrations', 'apply', DATABASE, '--local'])
  run(['d1', 'execute', DATABASE, '--local', '--file', file])
} finally {
  rmSync(dir, { recursive: true, force: true })
}

console.log(
  `Seeded ${DEMO_USER_NAME}: ${categories.length} categories, ${sections.length} sections, ${words.length} words.`,
)
