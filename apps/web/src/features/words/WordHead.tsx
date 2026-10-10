import { WORD_TYPE_LABELS, type Article, type StoredWord, type WordType } from '@wortschatz/shared'
import { articleClass } from '../../lib/article'

/**
 * The article badge for a noun (the lemma itself never repeats it), the type
 * badge for everything else. Lives on the top row next to the actions.
 */
export function WordBadge({ type, article }: { type: WordType; article?: Article | null }) {
  return (
    <span
      className={[
        'chip shrink-0',
        articleClass(article, 'badge') || 'bg-surface-2 text-muted',
      ].join(' ')}
      aria-label={article ? `Article ${article}` : undefined}
    >
      {article ?? WORD_TYPE_LABELS[type]}
    </span>
  )
}

/**
 * The CEFR level badge. Sits on the top row next to the article badge, styled
 * quieter so the article colour keeps the emphasis.
 */
export function WordLevelBadge({ level }: { level: string }) {
  return (
    <span
      className="chip shrink-0 border border-border bg-transparent text-muted"
      aria-label={`Level ${level}`}
    >
      {level}
    </span>
  )
}

/**
 * The lemma on its own full-width row below the badges and actions, so long
 * compounds wrap without squeezing the buttons — readable on phones.
 */
export function WordLemma({ lemma, article }: { lemma: string; article?: Article | null }) {
  return (
    <h3
      className={[
        'min-w-0 break-words text-lg font-semibold leading-snug line-clamp-2',
        articleClass(article),
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {lemma}
    </h3>
  )
}

/** Small facts above the meanings: forms a learner checks before reading on. */
export function WordMeta({ word }: { word: StoredWord }) {
  const facts: { label: string; value: string }[] = []

  if (word.type === 'noun') {
    facts.push({ label: 'Plural', value: word.details.plural })
    if (word.details.genitive) facts.push({ label: 'Genitive', value: word.details.genitive })
  }
  if (word.type === 'verb') {
    facts.push({ label: 'Präteritum', value: word.details.praeteritum })
    facts.push({
      label: 'Partizip II',
      value: `${word.details.auxiliary} ${word.details.partizipPerfekt}`,
    })
  }
  const tags: string[] = []
  if (word.type === 'verb') {
    if (word.details.isReflexive) tags.push('reflexive')
    if (word.details.isSeparable) tags.push('separable')
  }
  if (word.meanings.length > 1) {
    tags.push(`${word.meanings.length} meanings`)
  }

  if (facts.length === 0 && tags.length === 0) return null
  return (
    <div className="min-w-0 space-y-1.5 border-t border-border/60 pt-2">
      {facts.length > 0 && (
        <dl className="flex min-w-0 flex-wrap gap-1.5">
          {facts.map(({ label, value }) => (
            <div
              key={label}
              className="inline-flex min-w-0 max-w-full items-baseline gap-1.5 rounded-control border border-border bg-surface-2 px-2.5 py-1"
            >
              <dt className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-muted">
                {label}
              </dt>
              <dd className="min-w-0 break-words text-[13px] font-semibold leading-snug sm:text-sm">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {tags.length > 0 && (
        <div className="flex min-w-0 flex-wrap gap-1.5">
          {tags.map((text) => (
            <span key={text} className="chip bg-surface-2 text-muted">
              {text}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
