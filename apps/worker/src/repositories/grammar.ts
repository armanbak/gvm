import { desc, eq } from 'drizzle-orm'
import {
  aiGrammarResponseSchema,
  type AiGrammarResponse,
  type SaveGrammarInput,
  type SavedGrammar,
} from '@wortschatz/shared'
import { nowIso, ulid } from '../lib/ids'
import type { Db } from './db'
import * as t from './schema'

function toSaved(row: typeof t.grammarExplanations.$inferSelect): SavedGrammar | null {
  const parsed = aiGrammarResponseSchema.safeParse(
    safeJson(row.explanationJson),
  )
  if (!parsed.success) return null
  return {
    id: row.id,
    topic: row.topic,
    level: row.level as SavedGrammar['level'],
    explanation: parsed.data satisfies AiGrammarResponse,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

/** Newest first; rows with unreadable JSON are skipped, never crash the list. */
export async function listGrammar(db: Db, userId: string): Promise<SavedGrammar[]> {
  const rows = await db
    .select()
    .from(t.grammarExplanations)
    .where(eq(t.grammarExplanations.userId, userId))
    .orderBy(desc(t.grammarExplanations.updatedAt))
    .limit(200)
  const out: SavedGrammar[] = []
  for (const row of rows) {
    const entry = toSaved(row)
    if (entry) out.push(entry)
  }
  return out
}

/** Ownership check that every grammar route runs before it touches a row. */
export async function getGrammar(
  db: Db,
  userId: string,
  id: string,
): Promise<SavedGrammar | null> {
  const rows = await db
    .select()
    .from(t.grammarExplanations)
    .where(eq(t.grammarExplanations.id, id))
    .limit(1)
  const row = rows[0]
  if (!row || row.userId !== userId) return null
  return toSaved(row)
}

/** Same topic twice is two rows: re-saving after a re-explain keeps history. */
export async function createGrammar(
  db: Db,
  userId: string,
  input: SaveGrammarInput,
): Promise<SavedGrammar> {
  const now = nowIso()
  const id = ulid()
  await db.insert(t.grammarExplanations).values({
    id,
    userId,
    topic: input.topic.trim(),
    level: input.level,
    explanationJson: JSON.stringify(input.explanation),
    createdAt: now,
    updatedAt: now,
  })
  return {
    id,
    topic: input.topic.trim(),
    level: input.level,
    explanation: input.explanation,
    createdAt: now,
    updatedAt: now,
  }
}

export async function deleteGrammar(db: Db, userId: string, id: string): Promise<boolean> {
  const existing = await getGrammar(db, userId, id)
  if (!existing) return false
  await db.delete(t.grammarExplanations).where(eq(t.grammarExplanations.id, id))
  return true
}
