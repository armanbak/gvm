import {
  countWrapperWords,
  exportWrapperSchema,
  importInputFromLegacy,
  importInputFromWrapper,
  stripJsonFences,
  wortschatzExportSchema,
  type ExportWrapper,
  type ImportInput,
  type ParseIssue,
} from '@wortschatz/shared'
import type { BackupSummary } from './BackupSummary'

export interface ParsedBackup {
  input: ImportInput
  /** The current file only; the older one is restored through `/api/backup`. */
  wrapper: ExportWrapper | null
  summary: BackupSummary
}

export function readJson(text: string): unknown | null {
  try {
    return JSON.parse(stripJsonFences(text))
  } catch {
    return null
  }
}

function summarise(sections: number, words: number, categories: number, date: string | null) {
  return { words, categories, sections, date }
}

/**
 * Reads a dropped or pasted backup. The current file and the older one are both
 * welcome, and both arrive as the same `ImportInput` so merge looks identical.
 */
export function parseBackupFile(
  text: string,
): { ok: true; value: ParsedBackup } | { ok: false; issues: ParseIssue[] } {
  const json = readJson(text)
  if (json === null) {
    return { ok: false, issues: [{ path: 'json', message: 'That is not valid JSON.' }] }
  }

  const current = exportWrapperSchema.safeParse(json)
  if (current.success) {
    const value = current.data
    return {
      ok: true,
      value: {
        input: importInputFromWrapper(value),
        wrapper: value,
        summary: summarise(
          value.categories.reduce((total, c) => total + c.sections.length, 0),
          countWrapperWords(value),
          value.categories.length,
          value.exportedAt || null,
        ),
      },
    }
  }

  const older = wortschatzExportSchema.safeParse(json)
  if (older.success) {
    const value = older.data
    return {
      ok: true,
      value: {
        input: importInputFromLegacy(value),
        wrapper: null,
        summary: summarise(
          value.sections.length,
          value.words.length,
          value.categories.length,
          value.exportedAt ?? null,
        ),
      },
    }
  }

  return {
    ok: false,
    issues: [{ path: 'backup', message: 'That file is not a Wortschatz backup.' }],
  }
}
