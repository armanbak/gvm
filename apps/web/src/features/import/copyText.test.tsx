import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText } from './copyText'

type Writable = { writeText: (text: string) => Promise<void> }

const ORIGINAL = new Map<string, PropertyDescriptor | undefined>()

function setClipboard(value: unknown): void {
  if (!ORIGINAL.has('clipboard'))
    ORIGINAL.set('clipboard', Object.getOwnPropertyDescriptor(navigator, 'clipboard'))
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value })
}

function setExecCommand(value: unknown): void {
  const key = 'execCommand'
  if (!ORIGINAL.has(key)) ORIGINAL.set(key, Object.getOwnPropertyDescriptor(document, key))
  Object.defineProperty(document, key, { configurable: true, value, writable: true })
}

afterEach(() => {
  for (const [key, descriptor] of ORIGINAL) {
    const host = key === 'clipboard' ? (navigator as object) : (document as object)
    if (descriptor) Object.defineProperty(host, key, descriptor)
    else Reflect.deleteProperty(host, key)
  }
  ORIGINAL.clear()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('copyText', () => {
  it('prefers the async clipboard API', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined)
    setClipboard({ writeText } satisfies Writable)

    expect(await copyText('prompt')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('prompt')
    expect(document.body.querySelector('textarea')).toBeNull()
  })

  it('falls back to a hidden textarea when the API is missing', async () => {
    setClipboard(undefined)
    const exec = vi.fn(() => true)
    setExecCommand(exec)

    expect(await copyText('prompt')).toBe(true)
    expect(exec).toHaveBeenCalledWith('copy')
    expect(document.body.querySelector('textarea')).toBeNull()
  })

  it('says no when the browser blocks both paths', async () => {
    setClipboard({
      writeText: () => Promise.reject(new Error('denied')),
    } satisfies Writable)
    setExecCommand(() => false)

    expect(await copyText('prompt')).toBe(false)
    expect(document.body.querySelector('textarea')).toBeNull()
  })
})
