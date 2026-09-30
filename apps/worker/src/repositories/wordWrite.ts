import { and, eq, inArray } from 'drizzle-orm'
import type { StoredWord, Word } from '@wortschatz/shared'
import { buildFtsText } from '../lib/fts'
import { nowIso, ulid } from '../lib/ids'
import { runBatch, type BatchStatement, type Db } from './db'
import * as t from './schema'
import { linkOrders } from './links'
import { getWord } from './words'

/** Meaning ids currently attached to a word, for explicit child cleanup. */
async function meaningIdsOf(db: Db, wordId: string): Promise<string[]> {
  const rows = await db
    .select({ id: t.meanings.id })
    .from(t.meanings)
    .where(eq(t.meanings.wordId, wordId))
  return rows.map((row) => row.id)
}

/** Statements for one insert plus the id the row will get, before any batch runs. */
export interface PendingCreate {
  wordId: string
  statements: BatchStatement[]
}

/**
 * Every statement that writes one word. Callers that insert many words share a
 * `nextOrder` map so each one lands at the end of its section, and hand the
 * whole array to a single `runBatch`.
 */
export async function createWordStatements(
  db: Db,
  userId: string,
  word: Word,
  sectionIds: string[],
  nextOrder?: Map<string, number>,
): Promise<PendingCreate> {
  const now = nowIso()
  const wordId = ulid()
  const meaningIds = word.meanings.map(() => ulid())
  const exampleIds = word.meanings.map((m) => m.examples.map(() => ulid()))
  const orders = nextOrder ?? (await linkOrders(db, userId, sectionIds))
  const fts = buildFtsText(word)

  const statements: BatchStatement[] = [
    db.insert(t.words).values({
      id: wordId,
      userId,
      type: word.type,
      lemma: word.lemma,
      isImportant: word.isImportant ? 1 : 0,
      knownStatus: word.knownStatus,
      cefrLevel: word.cefrLevel,
      notes: word.notes,
      detailsJson: JSON.stringify(word.details),
      createdAt: now,
      updatedAt: now,
    }),
    ...word.meanings.map((m, index) =>
      db.insert(t.meanings).values({
        id: meaningIds[index]!,
        userId,
        wordId,
        isMain: m.isMain ? 1 : 0,
        persian: m.persian,
        persianNote: m.persianNote,
        germanExplanation: m.germanExplanation,
        preposition: m.preposition,
        prepositionCase: m.prepositionCase,
        sortOrder: index,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    ...word.meanings.flatMap((m, meaningIndex) =>
      m.examples.map((e, exampleIndex) =>
        db.insert(t.examples).values({
          id: exampleIds[meaningIndex]![exampleIndex]!,
          userId,
          meaningId: meaningIds[meaningIndex]!,
          german: e.german,
          persian: e.persian,
          sortOrder: exampleIndex,
          createdAt: now,
          updatedAt: now,
        }),
      ),
    ),
    ...sectionIds.map((sectionId) =>
      db.insert(t.sectionWords).values({
        sectionId,
        wordId,
        userId,
        sortOrder: orders.get(sectionId) ?? 0,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.insert(t.wordsFts).values({ wordId, ...fts }),
  ]
  if (nextOrder) {
    for (const sectionId of sectionIds) {
      nextOrder.set(sectionId, (nextOrder.get(sectionId) ?? 0) + 1)
    }
  }
  return { wordId, statements }
}

export async function createWord(
  db: Db,
  userId: string,
  word: Word,
  sectionIds: string[],
): Promise<StoredWord> {
  const pending = await createWordStatements(db, userId, word, sectionIds)
  await runBatch(db, pending.statements)
  const stored = await getWord(db, userId, pending.wordId)
  if (!stored) throw new Error('The word could not be read back after insertion.')
  return stored
}

/** The statements that rewrite one word's content; `null` when it is not yours. */
export async function updateWordStatements(
  db: Db,
  userId: string,
  id: string,
  word: Word,
): Promise<BatchStatement[] | null> {
  const existing = await getWord(db, userId, id)
  if (!existing) return null
  const oldMeaningIds = await meaningIdsOf(db, id)
  const now = nowIso()
  const meaningIds = word.meanings.map(() => ulid())
  const exampleIds = word.meanings.map((m) => m.examples.map(() => ulid()))
  const fts = buildFtsText(word)

  const statements: BatchStatement[] = [
    oldMeaningIds.length
      ? db.delete(t.examples).where(inArray(t.examples.meaningId, oldMeaningIds))
      : db.delete(t.examples).where(eq(t.examples.meaningId, '__none__')),
    db.delete(t.meanings).where(eq(t.meanings.wordId, id)),
    db
      .update(t.words)
      .set({
        type: word.type,
        lemma: word.lemma,
        isImportant: word.isImportant ? 1 : 0,
        knownStatus: word.knownStatus,
        cefrLevel: word.cefrLevel,
        notes: word.notes,
        detailsJson: JSON.stringify(word.details),
        updatedAt: now,
      })
      .where(eq(t.words.id, id)),
    ...word.meanings.map((m, index) =>
      db.insert(t.meanings).values({
        id: meaningIds[index]!,
        userId,
        wordId: id,
        isMain: m.isMain ? 1 : 0,
        persian: m.persian,
        persianNote: m.persianNote,
        germanExplanation: m.germanExplanation,
        preposition: m.preposition,
        prepositionCase: m.prepositionCase,
        sortOrder: index,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    ...word.meanings.flatMap((m, meaningIndex) =>
      m.examples.map((e, exampleIndex) =>
        db.insert(t.examples).values({
          id: exampleIds[meaningIndex]![exampleIndex]!,
          userId,
          meaningId: meaningIds[meaningIndex]!,
          german: e.german,
          persian: e.persian,
          sortOrder: exampleIndex,
          createdAt: now,
          updatedAt: now,
        }),
      ),
    ),
    db.delete(t.wordsFts).where(eq(t.wordsFts.wordId, id)),
    db.insert(t.wordsFts).values({ wordId: id, ...fts }),
  ]
  return statements
}

/** Replaces a word's content wholesale: meanings and examples are rewritten. */
export async function updateWord(
  db: Db,
  userId: string,
  id: string,
  word: Word,
): Promise<StoredWord | null> {
  const statements = await updateWordStatements(db, userId, id, word)
  if (!statements) return null
  await runBatch(db, statements)
  return getWord(db, userId, id)
}

/** Removes a set of words, their links and their search rows in one batch. */
export async function deleteWords(db: Db, userId: string, wordIds: string[]): Promise<number> {
  if (!wordIds.length) return 0
  const owned = await db
    .select({ id: t.words.id })
    .from(t.words)
    .where(and(eq(t.words.userId, userId), inArray(t.words.id, wordIds)))
  const ids = owned.map((row) => row.id)
  if (!ids.length) return 0
  const meaningRows = await db
    .select({ id: t.meanings.id })
    .from(t.meanings)
    .where(inArray(t.meanings.wordId, ids))
  const meaningIds = meaningRows.map((row) => row.id)
  await runBatch(db, [
    db.delete(t.wordsFts).where(inArray(t.wordsFts.wordId, ids)),
    meaningIds.length
      ? db.delete(t.examples).where(inArray(t.examples.meaningId, meaningIds))
      : db.delete(t.examples).where(eq(t.examples.meaningId, '__none__')),
    db.delete(t.meanings).where(inArray(t.meanings.wordId, ids)),
    db.delete(t.sectionWords).where(inArray(t.sectionWords.wordId, ids)),
    db.delete(t.words).where(inArray(t.words.id, ids)),
  ])
  return ids.length
}

/** Removes one word. Returns false when it does not exist or is not yours. */
export async function deleteWord(db: Db, userId: string, id: string): Promise<boolean> {
  return (await deleteWords(db, userId, [id])) > 0
}
