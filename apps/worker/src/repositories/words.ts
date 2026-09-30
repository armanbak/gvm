import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import type { ListQuery, SortOrder, StoredWord, Word } from '@wortschatz/shared'
import { toFtsQuery } from '../lib/fts'
import type { Db } from './db'
import * as t from './schema'

type WordRow = typeof t.words.$inferSelect
type MeaningRow = typeof t.meanings.$inferSelect
type ExampleRow = typeof t.examples.$inferSelect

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
      examples: examples
        .filter((e) => e.meaningId === m.id)
        .map((e) => ({ german: e.german, persian: e.persian })),
    })),
  } as Word
}

/** Turns a page of rows into `StoredWord`s with meanings, examples and links. */
async function hydrate(db: Db, userId: string, rows: WordRow[]): Promise<StoredWord[]> {
  if (!rows.length) return []
  const wordIds = rows.map((row) => row.id)
  const meaningRows = await db
    .select()
    .from(t.meanings)
    .where(and(eq(t.meanings.userId, userId), inArray(t.meanings.wordId, wordIds)))
    .orderBy(asc(t.meanings.wordId), asc(t.meanings.sortOrder))
  const meaningIds = meaningRows.map((row) => row.id)
  const exampleRows = meaningIds.length
    ? await db
        .select()
        .from(t.examples)
        .where(and(eq(t.examples.userId, userId), inArray(t.examples.meaningId, meaningIds)))
        .orderBy(asc(t.examples.meaningId), asc(t.examples.sortOrder))
    : []
  const linkRows = await db
    .select({ wordId: t.sectionWords.wordId, sectionId: t.sectionWords.sectionId })
    .from(t.sectionWords)
    .where(and(eq(t.sectionWords.userId, userId), inArray(t.sectionWords.wordId, wordIds)))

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
      sql`${t.words.id} IN (SELECT sw.word_id FROM section_words sw
        JOIN sections s ON s.id = sw.section_id WHERE s.category_id = ${query.categoryId})`,
    )
  const fts = query.q ? toFtsQuery(query.q) : null
  // A query made only of punctuation has no FTS expression, so nothing matches.
  if (fts)
    clauses.push(sql`${t.words.id} IN (SELECT word_id FROM words_fts WHERE words_fts MATCH ${fts})`)
  else if (query.q) clauses.push(sql`0`)
  return and(...clauses)
}

function orderBy(sort: SortOrder) {
  if (sort === 'az') return [asc(t.words.lemma), asc(t.words.id)]
  if (sort === 'important') return [desc(t.words.isImportant), asc(t.words.lemma), asc(t.words.id)]
  return [desc(t.words.updatedAt), desc(t.words.id)]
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
  for (let i = 0; i < unique.length; i += 400) {
    const chunk = unique.slice(i, i + 400)
    const rows = await db
      .select()
      .from(t.words)
      .where(and(eq(t.words.userId, userId), inArray(t.words.id, chunk)))
      .orderBy(asc(t.words.lemma), asc(t.words.id))
    out.push(...(await hydrate(db, userId, rows)))
  }
  return out
}

/** The subset of `wordIds` the user actually owns; foreign ids are dropped. */
export async function ownedWordIds(db: Db, userId: string, wordIds: string[]): Promise<string[]> {
  if (!wordIds.length) return []
  const rows = await db
    .select({ id: t.words.id })
    .from(t.words)
    .where(and(eq(t.words.userId, userId), inArray(t.words.id, wordIds)))
  return rows.map((row) => row.id)
}

/** Section ids of a set of words, used to decide smart-delete outcomes. */
export async function wordSectionMap(
  db: Db,
  userId: string,
  wordIds: string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  if (!wordIds.length) return map
  const rows = await db
    .select({ wordId: t.sectionWords.wordId, sectionId: t.sectionWords.sectionId })
    .from(t.sectionWords)
    .where(and(eq(t.sectionWords.userId, userId), inArray(t.sectionWords.wordId, wordIds)))
  for (const row of rows) {
    const list = map.get(row.wordId) ?? []
    list.push(row.sectionId)
    map.set(row.wordId, list)
  }
  return map
}
