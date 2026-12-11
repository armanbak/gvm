import { describe, expect, it } from 'vitest'
import {
  deleteFileHandle,
  openRememberedFile,
  pickVideoFile,
  saveFileHandle,
  supportsFilePicker,
} from './localFileAccess'

function fakeHandle(file: File, permission: PermissionState = 'granted') {
  return {
    kind: 'file' as const,
    name: file.name,
    getFile: async () => file,
    queryPermission: async () => permission,
    requestPermission: async () => permission,
  } as unknown as FileSystemFileHandle
}

describe('localFileAccess', () => {
  it('reports picker support from the host', () => {
    expect(supportsFilePicker(undefined)).toBe(false)
    expect(supportsFilePicker({} as never)).toBe(false)
    expect(
      supportsFilePicker({
        showOpenFilePicker: async () => [],
      } as never),
    ).toBe(true)
  })

  it('returns the picked file and its handle', async () => {
    const file = new File(['bytes'], 'clip.mp4', { type: 'video/mp4' })
    const handle = fakeHandle(file)
    const picked = await pickVideoFile({ showOpenFilePicker: async () => [handle] } as never)
    expect(picked?.file).toBe(file)
    expect(picked?.handle).toBe(handle)
  })

  it('treats a dismissed picker as a cancel, not an error', async () => {
    const host = {
      showOpenFilePicker: async () => {
        throw new DOMException('User cancelled', 'AbortError')
      },
    } as never
    await expect(pickVideoFile(host)).resolves.toBeNull()
    await expect(pickVideoFile({} as never)).resolves.toBeNull()
  })

  it('recognizes a cancel even when the error is not an Error instance', async () => {
    // Browser DOMExceptions do not inherit from Error, unlike Node's.
    const host = {
      showOpenFilePicker: async () => {
        throw { name: 'AbortError', message: 'cancelled' }
      },
    } as never
    await expect(pickVideoFile(host)).resolves.toBeNull()
  })

  it('propagates picker failures so the caller can fall back to a plain input', async () => {
    const broken = {
      showOpenFilePicker: async () => {
        throw new TypeError('Invalid type')
      },
    } as never
    await expect(pickVideoFile(broken)).rejects.toThrow('Invalid type')
  })

  it('propagates a getFile failure after a successful pick', async () => {
    const handle = {
      kind: 'file',
      name: 'clip.mp4',
      getFile: async () => {
        throw new DOMException('denied', 'SecurityError')
      },
    } as unknown as FileSystemFileHandle
    const host = { showOpenFilePicker: async () => [handle] } as never
    await expect(pickVideoFile(host)).rejects.toThrow('denied')
  })

  it('no-ops gracefully when IndexedDB is unavailable (node, private mode)', async () => {
    await expect(
      saveFileHandle('local:clip', fakeHandle(new File(['x'], 'clip.mp4'))),
    ).resolves.toBeUndefined()
    await expect(deleteFileHandle('local:clip')).resolves.toBeUndefined()
    await expect(openRememberedFile('local:clip')).resolves.toBeNull()
  })
})
