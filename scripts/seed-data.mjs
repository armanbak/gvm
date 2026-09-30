/**
 * Demo content for `npm run seed`. Ids are stable so re-seeding replaces the
 * same rows instead of duplicating them, and every shape matches the Zod
 * schemas in `shared/src/schemas.ts`.
 */

export const DEMO_USER_ID = 'seed_user'
export const DEMO_USER_NAME = 'Demo'
const BASE_TIME = Date.parse('2026-01-01T00:00:00.000Z')

/** Deterministic timestamp so the "newest" sort order is stable across runs. */
export function seedTime(step) {
  return new Date(BASE_TIME + step * 60_000).toISOString()
}

export const categories = [
  { id: 'seed_cat_1', name: 'Alltag', color: 'teal', sortOrder: 1 },
  { id: 'seed_cat_2', name: 'Arbeit & Schule', color: 'indigo', sortOrder: 2 },
  { id: 'seed_cat_3', name: 'Reise', color: 'sand', sortOrder: 3 },
]

export const sections = [
  { id: 'seed_sec_1', categoryId: 'seed_cat_1', name: 'Wohnung', sortOrder: 1 },
  { id: 'seed_sec_2', categoryId: 'seed_cat_1', name: 'Essen', sortOrder: 2 },
  { id: 'seed_sec_3', categoryId: 'seed_cat_2', name: 'Beruf', sortOrder: 1 },
  { id: 'seed_sec_4', categoryId: 'seed_cat_2', name: 'Verben', sortOrder: 2 },
  { id: 'seed_sec_5', categoryId: 'seed_cat_3', name: 'Unterwegs', sortOrder: 1 },
  { id: 'seed_sec_6', categoryId: 'seed_cat_3', name: 'Probleme', sortOrder: 2 },
]

