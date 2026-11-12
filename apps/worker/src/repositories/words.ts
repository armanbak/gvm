import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import type { ListQuery, SortOrder, StoredWord, Word } from '@wortschatz/shared'
import { toFtsLemmaQuery } from '../lib/fts'
import type { Db } from './db'
import * as t from './schema'

type WordRow = typeof t.words.$inferSelect
type MeaningRow = typeof t.meanings.$inferSelect
type ExampleRow = typeof t.examples.$inferSelect

/**
 * D1/SQLite bound-parameter ceiling: a single `IN (...)` with 200 ids (plus
 * the meanings/examples fan-out) fails, so every id-list query is chunked.
 * 50 stays well under the limit while keeping the query count small.
 */
const IN_CHUNK = 50

function chunk<T>(values: readonly T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < values.length; i += size) out.push(values.slice(i, i + size))
  return out
}

/** Parses the stored `similar_words_json`, tolerating old or corrupt rows. */
function parseSimilarWords(json: string | null): Word['meanings'][number]['similarWords'] {
  if (!json) return []
  try {
    const parsed = JSON.parse(json) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (entry): entry is { word: string; differenceFa: string } =>
          typeof entry === 'object' &&
          entry !== null &&
          typeof (entry as { word?: unknown }).word === 'string' &&
          typeof (entry as { differenceFa?: unknown }).differenceFa === 'string',
      )
      .map((entry) => ({ word: entry.word, differenceFa: entry.differenceFa }))
  } catch {
    return []
  }
}

/** Parses the stored `details_json`, which is written only after wordSchema. */
function toWord(row: WordRow, meanings: MeaningRow[], examples: ExampleRow[]): Word {
  return {
    type: row.type as Word['type'],
    lemma: row.lemma,
    cefrLevel: row.cefrLevel as Word['cefrLevel'],
    isImportant: row.isImportant === 1,
    knownStatus: row.knownStatus as Word['knownStatus'],
    notes: row.notes,
    details: JSON.parse(row.detailsJson) as Word['details'],
    meanings: meanings.map((m) => ({
      persian: m.persian,
      germanExplanation: m.germanExplanation,
      persianNote: m.persianNote,
      preposition: m.preposition,
      prepositionCase: m.prepositionCase as Word['meanings'][number]['prepositionCase'],
      isMain: m.isMain === 1,
      similarWords: parseSimilarWords(m.similarWordsJson),
      examples: examples
        .filter((e) => e.meaningId === m.id)
        .map((e) => ({ german: e.german })),
    })),
  } as Word
}

/** Turns a page of rows into `StoredWord`s with meanings, examples and links. */
async function hydrate(db: Db, userId: string, rows: WordRow[]): Promise<StoredWord[]> {
  if (!rows.length) return []
  const wordIds = rows.map((row) => row.id)
  const meaningRows: MeaningRow[] = []
  for (const ids of chunk(wordIds, IN_CHUNK)) {
    const page = await db
      .select()
      .from(t.meanings)
      .where(and(eq(t.meanings.userId, userId), inArray(t.meanings.wordId, ids)))
      .orderBy(asc(t.meanings.wordId), asc(t.meanings.sortOrder))
    meaningRows.push(...page)
  }
  const meaningIds = meaningRows.map((row) => row.id)
  const exampleRows: ExampleRow[] = []
  for (const ids of chunk(meaningIds, IN_CHUNK)) {
    if (!ids.length) break
    const page = await db
      .select()
      .from(t.examples)
      .where(and(eq(t.examples.userId, userId), inArray(t.examples.meaningId, ids)))
      .orderBy(asc(t.examples.meaningId), asc(t.examples.sortOrder))
    exampleRows.push(...page)
  }
  const linkRows: { wordId: string; sectionId: string }[] = []
  const categoryLinkRows: { wordId: string; categoryId: string }[] = []
  for (const ids of chunk(wordIds, IN_CHUNK)) {
    const page = await db
      .select({ wordId: t.sectionWords.wordId, sectionId: t.sectionWords.sectionId })
      .from(t.sectionWords)
      .where(and(eq(t.sectionWords.userId, userId), inArray(t.sectionWords.wordId, ids)))
    linkRows.push(...page)
    const categoryPage = await db
      .select({ wordId: t.categoryWords.wordId, categoryId: t.categoryWords.categoryId })
      .from(t.categoryWords)
      .where(and(eq(t.categoryWords.userId, userId), inArray(t.categoryWords.wordId, ids)))
    categoryLinkRows.push(...categoryPage)
  }

  return rows.map((row) => {
    const word = toWord(
      row,
      meaningRows.filter((m) => m.wordId === row.id),
      exampleRows,
    )
    return {
      ...word,
      id: row.id,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      sectionIds: linkRows.filter((l) => l.wordId === row.id).map((l) => l.sectionId),
      categoryIds: categoryLinkRows
        .filter((l) => l.wordId === row.id)
        .map((l) => l.categoryId),
    }
  })
}

/** Maps the shared list query onto SQL predicates (AND semantics). */
function predicates(userId: string, query: ListQuery) {
  const clauses = [eq(t.words.userId, userId)]
  if (query.type && query.type !== 'all') clauses.push(eq(t.words.type, query.type))
  if (query.article && query.article !== 'all')
    clauses.push(sql`json_extract(${t.words.detailsJson}, '$.article') = ${query.article}`)
  if (query.known && query.known !== 'all') clauses.push(eq(t.words.knownStatus, query.known))
  if (query.important === '1') clauses.push(eq(t.words.isImportant, 1))
  if (query.cefr && query.cefr !== 'all') clauses.push(eq(t.words.cefrLevel, query.cefr))
  if (query.multi === '1')
    clauses.push(sql`(SELECT COUNT(*) FROM meanings m WHERE m.word_id = ${t.words.id}) > 1`)
  if (query.sectionId)
    clauses.push(
      sql`${t.words.id} IN (SELECT word_id FROM section_words WHERE section_id = ${query.sectionId})`,
    )
  if (query.categoryId)
    clauses.push(
      sql`(${t.words.id} IN (SELECT cw.word_id FROM category_words cw
          WHERE cw.category_id = ${query.categoryId})
        OR ${t.words.id} IN (SELECT sw.word_id FROM section_words sw
          JOIN sections s ON s.id = sw.section_id
          WHERE s.category_id = ${query.categoryId}))`,
    )
  const fts = query.q ? toFtsLemmaQuery(query.q) : null
  // A query made only of punctuation has no FTS expression, so nothing matches.
  if (fts)
    clauses.push(sql`${t.words.id} IN (SELECT word_id FROM words_fts WHERE words_fts MATCH ${fts})`)
  else if (query.q) clauses.push(sql`0`)
  return and(...clauses)
}

function orderBy(sort: SortOrder) {
  if (sort === 'az') return [asc(t.words.lemma), asc(t.words.id)]
  if (sort === 'important') return [desc(t.words.isImportant), asc(t.words.lemma), asc(t.words.id)]
  return [desc(t.words.createdAt), desc(t.words.id)]
}

/** One page of words plus the cursor for the next page (`null` when exhausted). */
export async function listWords(
  db: Db,
  userId: string,
  query: ListQuery,
): Promise<{ words: StoredWord[]; nextCursor: string | null }> {
  const limit = query.limit ?? 50
  const offset = Number.parseInt(query.cursor ?? '0', 10)
  const where = predicates(userId, query)
  const rows = await db
    .select()
    .from(t.words)
    .where(where)
    .orderBy(...orderBy(query.sort ?? 'newest'))
    .limit(limit + 1)
    .offset(offset)
  const page = rows.slice(0, limit)
  return {
    words: await hydrate(db, userId, page),
    nextCursor: rows.length > limit ? String(offset + limit) : null,
  }
}

export async function getWord(db: Db, userId: string, id: string): Promise<StoredWord | null> {
  const rows = await db.select().from(t.words).where(eq(t.words.id, id)).limit(1)
  const row = rows[0]
  if (!row || row.userId !== userId) return null
  const [stored] = await hydrate(db, userId, [row])
  return stored ?? null
}

/** Words by id, in chunks so a large selection never overflows one statement. */
export async function getWordsByIds(db: Db, userId: string, ids: string[]): Promise<StoredWord[]> {
  const unique = [...new Set(ids)]
  const out: StoredWord[] = []
  for (let i = 0; i < unique.length; i += IN_CHUNK) {
    const chunkIds = unique.slice(i, i + IN_CHUNK)
    const rows = await db
      .select()
      .from(t.words)
      .where(and(eq(t.words.userId, userId), inArray(t.words.id, chunkIds)))
      .orderBy(asc(t.words.lemma), asc(t.words.id))
    out.push(...(await hydrate(db, userId, rows)))
  }
  return out
}

/** The subset of `wordIds` the user actually owns; foreign ids are dropped. */
export async function ownedWordIds(db: Db, userId: string, wordIds: string[]): Promise<string[]> {
  if (!wordIds.length) return []
  const out: string[] = []
  for (const ids of chunk([...new Set(wordIds)], IN_CHUNK)) {
    const rows = await db
      .select({ id: t.words.id })
      .from(t.words)
      .where(and(eq(t.words.userId, userId), inArray(t.words.id, ids)))
    out.push(...rows.map((row) => row.id))
  }
  return out
}

/** Direct category ids of a set of words, used to decide smart-delete outcomes. */
export async function wordCategoryMap(
  db: Db,
  userId: string,
  wordIds: string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  if (!wordIds.length) return map
  for (const ids of chunk([...new Set(wordIds)], IN_CHUNK)) {
    const rows = await db
      .select({ wordId: t.categoryWords.wordId, categoryId: t.categoryWords.categoryId })
      .from(t.categoryWords)
      .where(and(eq(t.categoryWords.userId, userId), inArray(t.categoryWords.wordId, ids)))
    for (const row of rows) {
      const list = map.get(row.wordId) ?? []
      list.push(row.categoryId)
      map.set(row.wordId, list)
    }
  }
  return map
}

/** Section ids of a set of words, used to decide smart-delete outcomes. */
export async function wordSectionMap(
  db: Db,
  userId: string,
  wordIds: string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  if (!wordIds.length) return map
  for (const ids of chunk([...new Set(wordIds)], IN_CHUNK)) {
    const rows = await db
      .select({ wordId: t.sectionWords.wordId, sectionId: t.sectionWords.sectionId })
      .from(t.sectionWords)
      .where(and(eq(t.sectionWords.userId, userId), inArray(t.sectionWords.wordId, ids)))
    for (const row of rows) {
      const list = map.get(row.wordId) ?? []
      list.push(row.sectionId)
      map.set(row.wordId, list)
    }
  }
  return map
}
