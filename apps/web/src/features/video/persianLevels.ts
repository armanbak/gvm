import { CEFR_LEVELS, type CefrLevel } from '@wortschatz/shared'

const STORAGE_KEY = 'wortschatz.persianLevels.v1'
const MAX_ENTRIES = 2_000

interface Entry {
  /** null means the model could not judge this selection; do not prefetch it again. */
  level: CefrLevel | null
  updatedAt: number
}

let memory: Map<string, Entry> | null = null

function keyFor(selection: string): string {
  return selection.trim().toLocaleLowerCase('de')
}

function isCefrLevel(value: unknown): value is CefrLevel {
  return typeof value === 'string' && (CEFR_LEVELS as readonly string[]).includes(value)
}

function load(): Map<string, Entry> {
  if (memory) return memory
  const entries = new Map<string, Entry>()
  memory = entries
  if (typeof localStorage === 'undefined') return entries
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return entries
    const parsed = JSON.parse(raw) as unknown
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return entries
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value !== 'object' || value === null) continue
      const { level, updatedAt } = value as Partial<Entry>
      if (level !== null && !isCefrLevel(level)) continue
      entries.set(key, {
        level,
        updatedAt: typeof updatedAt === 'number' ? updatedAt : 0,
      })
    }
  } catch {
    /* corrupt level cache self-heals on the next batch */
  }
  return entries
}

function persist(entries: Map<string, Entry>): void {
  if (typeof localStorage === 'undefined') return
  try {
    const sorted = [...entries.entries()]
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
      .slice(0, MAX_ENTRIES)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(sorted)))
  } catch {
    /* private mode or quota: the session cache still works */
  }
}

/** A cached AI estimate: a level, null (unknown), or undefined (never seen). */
export function readPersianLevel(selection: string): CefrLevel | null | undefined {
  return load().get(keyFor(selection))?.level
}

/** True when `level` is at or above `minLevel` on the A1→C2 scale. */
export function cefrAtLeast(level: CefrLevel, minLevel: CefrLevel): boolean {
  return CEFR_LEVELS.indexOf(level) >= CEFR_LEVELS.indexOf(minLevel)
}

export interface PersianLevelWrite {
  selection: string
  level: CefrLevel | null
}

/** Remembers AI level estimates in one localStorage write. */
export function writePersianLevels(writes: PersianLevelWrite[]): void {
  if (writes.length === 0) return
  const entries = load()
  const updatedAt = Date.now()
  for (const { selection, level } of writes) {
    entries.set(keyFor(selection), { level, updatedAt })
  }
  if (entries.size > MAX_ENTRIES) {
    const oldest = [...entries.entries()].sort((a, b) => a[1].updatedAt - b[1].updatedAt)
    for (const [key] of oldest.slice(0, entries.size - MAX_ENTRIES)) entries.delete(key)
  }
  persist(entries)
}

/** Test hook: forget everything held in memory (localStorage is untouched). */
export function clearPersianLevelMemory(): void {
  memory = null
}
