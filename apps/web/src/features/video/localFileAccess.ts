/**
 * Remembering where a local video lives, without uploading a byte of it.
 *
 * A web page cannot store a file's path (`/home/user/Film.mkv`) and reopen
 * it later — paths are meaningless across browsers and devices. What the
 * File System Access API offers instead is a *handle*: an opaque reference
 * to the file the reader picked, which survives reloads when kept in
 * IndexedDB. Replaying then asks the browser for read permission (a click
 * the reader makes anyway) and reads the file straight from disk.
 *
 * Chromium supports this; Firefox and Safari do not, so every function here
 * degrades to a no-op and the caller falls back to re-picking the file (the
 * remembered subtitles and position live in `localLibrary.ts` either way).
 */

type PermissionMode = { mode?: 'read' | 'readwrite' }

interface HandleWithPermission extends FileSystemFileHandle {
  queryPermission?: (descriptor?: PermissionMode) => Promise<PermissionState>
  requestPermission?: (descriptor?: PermissionMode) => Promise<PermissionState>
}

interface FilePickerOptions {
  multiple?: boolean
  excludeAcceptAllOption?: boolean
  types?: { description: string; accept: Record<string, string[]> }[]
}

interface FilePickerWindow {
  showOpenFilePicker?: (options?: FilePickerOptions) => Promise<FileSystemFileHandle[]>
}

const DB_NAME = 'wortschatz-local-files'
const STORE_NAME = 'handles'

/** The picker is offered by this browser (Chromium family, mostly). */
export function supportsFilePicker(
  host: FilePickerWindow | undefined = globalThis as FilePickerWindow,
): boolean {
  return typeof host?.showOpenFilePicker === 'function'
}

export interface PickedVideoFile {
  file: File
  handle: FileSystemFileHandle
}

/**
 * Opens the system picker for one video file. Resolves null when the reader
 * cancels; rejects only on unexpected picker failures.
 */
export async function pickVideoFile(
  host: FilePickerWindow | undefined = globalThis as FilePickerWindow,
): Promise<PickedVideoFile | null> {
  const showOpenFilePicker = host?.showOpenFilePicker
  if (typeof showOpenFilePicker !== 'function') return null
  let handles: FileSystemFileHandle[]
  try {
    handles = await showOpenFilePicker.call(host, {
      multiple: false,
      types: [
        {
          description: 'Video files',
          accept: {
            'video/*': ['.mp4', '.mkv', '.webm', '.mov', '.avi', '.m4v', '.mpg', '.mpeg'],
          },
        },
      ],
    })
  } catch (error) {
    // Dismissing the picker is a normal outcome, not a failure.
    // DOMExceptions are not Error subclasses in browsers, so match by name.
    if ((error as { name?: unknown } | null)?.name === 'AbortError') return null
    throw error
  }
  const handle = handles[0]
  if (!handle) return null
  return { file: await handle.getFile(), handle }
}

/* --------------------------------------------------------- IndexedDB store */

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      let request: IDBOpenDBRequest
      try {
        request = indexedDB.open(DB_NAME, 1)
      } catch {
        resolve(null)
        return
      }
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE_NAME)) {
          request.result.createObjectStore(STORE_NAME)
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    })
  }
  return dbPromise
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> {
  const db = await openDb()
  if (!db) return null
  return new Promise<T | null>((resolve) => {
    try {
      const transaction = db.transaction(STORE_NAME, mode)
      const request = run(transaction.objectStore(STORE_NAME))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      transaction.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

/** Keeps the handle for one remembered video. Best effort: private mode and
 *  browsers without IndexedDB simply skip remembering. */
export async function saveFileHandle(
  videoKey: string,
  handle: FileSystemFileHandle,
): Promise<void> {
  await withStore('readwrite', (store) => store.put(handle, videoKey))
}

async function loadFileHandle(videoKey: string): Promise<FileSystemFileHandle | null> {
  const handle = await withStore<FileSystemFileHandle>('readonly', (store) =>
    store.get(videoKey),
  )
  return handle ?? null
}

/** Drops a remembered handle (file forgotten, moved, or permission denied). */
export async function deleteFileHandle(videoKey: string): Promise<void> {
  await withStore('readwrite', (store) => store.delete(videoKey))
}

/**
 * Reads a remembered file back from disk, asking for read permission first
 * when the browser requires the reader's say-so. Resolves null when there
 * is no handle, permission was refused, or the file no longer exists there
 * — the caller then asks the reader to pick the file again.
 */
export async function openRememberedFile(videoKey: string): Promise<File | null> {
  const handle = (await loadFileHandle(videoKey)) as HandleWithPermission | null
  if (!handle) return null
  let permission: PermissionState | undefined
  try {
    if (typeof handle.queryPermission === 'function') {
      permission = await handle.queryPermission({ mode: 'read' })
    }
    if (permission === 'prompt' && typeof handle.requestPermission === 'function') {
      permission = await handle.requestPermission({ mode: 'read' })
    }
  } catch {
    // e.g. transient activation expired before the prompt: fall back to a
    // re-pick, but keep the handle for the next attempt.
    return null
  }
  if (permission === 'denied') return null
  try {
    return await handle.getFile()
  } catch (error) {
    // Moved or deleted since it was remembered: forget the stale handle so
    // the next pick stores a fresh one. Other failures keep it.
    // (Name-based: DOMExceptions are not Error subclasses in browsers.)
    if ((error as { name?: unknown } | null)?.name === 'NotFoundError') {
      await deleteFileHandle(videoKey)
    }
    return null
  }
}
