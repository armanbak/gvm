/**
 * Route-chunk preloading so taps on the phone bottom bar feel instant.
 *
 * Every destination is its own lazy chunk (see `routes.tsx`). The first tap
 * on a not-yet-loaded page suspends inside a `startTransition` navigation, so
 * the old page stays on screen with zero feedback and the tap looks dead —
 * the user taps again. Warming the chunk on touch-start/hover/focus (and the
 * rest once the browser is idle) removes that dead first tap.
 */

export type PageLoaderMap = Record<string, () => Promise<unknown>>

export interface Prefetcher {
  prefetch(loaders: PageLoaderMap, path: string): void
  prefetchAll(loaders: PageLoaderMap): void
}

/**
 * A prefetch-once cache. Failed loads are forgotten so a later tap can retry
 * the real navigation instead of staying broken.
 */
export function createPrefetcher(): Prefetcher {
  const seen = new Set<string>()
  return {
    prefetch(loaders, path) {
      if (seen.has(path)) return
      const load = loaders[path]
      if (!load) return
      seen.add(path)
      void load().catch(() => {
        seen.delete(path)
      })
    },
    prefetchAll(loaders) {
      for (const path of Object.keys(loaders)) this.prefetch(loaders, path)
    },
  }
}

export const libraryPageLoader = () => import('./features/words/LibraryPage')
export const learnPageLoader = () => import('./features/learn/LearnTabs')
export const labPageLoader = () => import('./features/lab/LabPage')
export const reviewPageLoader = () => import('./features/review/ReviewPage')
export const wordEditorPageLoader = () => import('./features/words/WordEditorPage')
export const categoriesPageLoader = () => import('./features/categories/CategoriesPage')
export const settingsPageLoader = () => import('./features/settings/SettingsPage')
export const importPageLoader = () => import('./features/import/ImportPage')
export const watchPageLoader = () => import('./features/video/WatchPage')
export const readPageLoader = () => import('./features/reading/ReadPage')

/** Chunk loader per destination, shared by the router and the prefetchers. */
export const pageLoaders: PageLoaderMap = {
  '/library': libraryPageLoader,
  '/learn': learnPageLoader,
  '/lab': labPageLoader,
  '/review': reviewPageLoader,
  '/words': wordEditorPageLoader,
  '/categories': categoriesPageLoader,
  '/settings': settingsPageLoader,
  '/import': importPageLoader,
  '/watch': watchPageLoader,
  '/read': readPageLoader,
}

/**
 * Maps a link target to its chunk key: library sub-paths share one chunk,
 * query strings (e.g. `/learn?tab=quiz`) never name a chunk.
 */
export function normalizePagePath(path: string): string {
  const clean = path.split('?')[0] ?? ''
  if (clean === '/' || clean.startsWith('/library')) return '/library'
  if (clean.startsWith('/words')) return '/words'
  if (clean.startsWith('/read')) return '/read'
  return clean
}

const shared = createPrefetcher()

/** Warm one destination chunk; safe to call on every touch-start and hover. */
export function prefetchPage(path: string): void {
  shared.prefetch(pageLoaders, normalizePagePath(path))
}

/**
 * Warms every destination chunk once the browser is idle (or after a short
 * delay where idle callbacks are unavailable, e.g. Safari). Returns a cleanup
 * that cancels the scheduled work.
 */
export function prefetchIdlePages(): () => void {
  if (typeof window === 'undefined') return () => {}
  const run = () => shared.prefetchAll(pageLoaders)
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(run, { timeout: 2500 })
    return () => window.cancelIdleCallback?.(id)
  }
  const timer = setTimeout(run, 1500)
  return () => clearTimeout(timer)
}
