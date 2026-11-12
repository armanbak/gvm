import {
  FREE_BOOKS,
  gutenbergCoverUrl,
  type BookCatalogHit,
  type CefrLevel,
} from '@wortschatz/shared'

/**
 * Online catalogue search through Gutendex, the community JSON mirror of
 * Project Gutenberg. Only German books are requested; the level is a hint for
 * learners because Gutenberg has no CEFR metadata.
 */

const ENDPOINT = 'https://gutendex.com/books'
const FETCH_TIMEOUT_MS = 12_000
const USER_AGENT = 'Wortschatz/0.1 (German learning reader)'
const MAX_RESULTS = 24

interface GutendexAuthor {
  name?: string
}

interface GutendexBook {
  id?: number
  title?: string
  subjects?: string[]
  bookshelves?: string[]
  authors?: GutendexAuthor[]
  download_count?: number
}

interface GutendexEnvelope {
  results?: GutendexBook[]
}

const CURATED_LEVEL = new Map<number, CefrLevel>(FREE_BOOKS.map((book) => [book.gutenbergId, book.level]))

/**
 * A rough guide, not a promise. Children's books and short tales tend to sit
 * lower; philosophy, poetry and academic prose tend to sit higher.
 */
export function estimateCefrLevel(subjects: string[], title: string): CefrLevel {
  const text = `${title} ${subjects.join(' ')}`.toLocaleLowerCase('de')
  if (/kinder|jugend|märchen|fabel|sagen|struwwelpeter|bilderbuch/.test(text)) return 'A2'
  if (/roman|erzählung|abenteuer|reise|heimat/.test(text)) return 'B1'
  if (/philosophie|lyrik|poesie|theologie|wissenschaft|geschichte|essay/.test(text)) return 'C1'
  return 'B2'
}

function toHit(book: GutendexBook): BookCatalogHit | null {
  const id = book.id
  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return null
  const title = book.title?.trim()
  if (!title) return null
  const curated = CURATED_LEVEL.get(id)
  const subjects = Array.isArray(book.subjects) ? book.subjects.filter(Boolean).slice(0, 3) : []
  const author = book.authors?.map((entry) => entry.name?.trim()).filter(Boolean).join(', ') ?? ''
  const shelfTags = Array.isArray(book.bookshelves) ? book.bookshelves.slice(0, 2) : []
  return {
    gutenbergId: id,
    title,
    author: author || 'Unbekannt',
    level: curated ?? estimateCefrLevel(subjects, title),
    levelEstimated: curated === undefined,
    description:
      subjects.length > 0
        ? subjects.join(' · ')
        : `Projekt Gutenberg · Buch ${id}`,
    coverUrl: gutenbergCoverUrl(id),
    tags: shelfTags.length > 0 ? shelfTags : subjects.slice(0, 2),
  }
}

/** Searches German Gutenberg books. Throws when Gutendex cannot be reached. */
export async function searchGutenbergCatalog(
  query: string,
  fetchImpl: typeof fetch = fetch,
): Promise<BookCatalogHit[]> {
  const url = `${ENDPOINT}/?languages=de&search=${encodeURIComponent(query)}&sort=popular`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const response = await fetchImpl(url, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`Gutendex replied ${response.status}`)
    const body = (await response.json().catch(() => null)) as GutendexEnvelope | null
    const results = body?.results
    if (!Array.isArray(results)) throw new Error('Gutendex returned an unexpected answer.')
    return results
      .map(toHit)
      .filter((hit): hit is BookCatalogHit => hit !== null)
      .slice(0, MAX_RESULTS)
  } finally {
    clearTimeout(timer)
  }
}
