import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, normalizeSettings } from './settings'

describe('normalizeSettings', () => {
  it('fills missing keys with defaults', () => {
    expect(normalizeSettings({})).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings({ theme: 'dark' })).toMatchObject({
      theme: 'dark',
      lemmaForm: 'input',
      flexibleFields: true,
    })
  })

  it('migrates the legacy infinitive toggle', () => {
    expect(normalizeSettings({ verbsToInfinitive: true }).lemmaForm).toBe('infinitive')
    expect(normalizeSettings({ verbsToInfinitive: false }).lemmaForm).toBe('input')
  })

  it('never overrides an explicit lemma form with the legacy flag', () => {
    expect(
      normalizeSettings({ lemmaForm: 'base', verbsToInfinitive: true }).lemmaForm,
    ).toBe('base')
    expect(normalizeSettings({ lemmaForm: 'input', verbsToInfinitive: true }).lemmaForm).toBe(
      'input',
    )
  })

  it('defaults the library page size and keeps valid choices', () => {
    expect(normalizeSettings({}).wordsPerPage).toBe(10)
    expect(normalizeSettings({ wordsPerPage: 25 }).wordsPerPage).toBe(25)
    expect(normalizeSettings({ wordsPerPage: -1 }).wordsPerPage).toBe(-1)
  })

  it('falls back to the default page size for unknown values', () => {
    expect(normalizeSettings({ wordsPerPage: 7 as never }).wordsPerPage).toBe(10)
    expect(normalizeSettings({ wordsPerPage: undefined }).wordsPerPage).toBe(10)
  })
})
