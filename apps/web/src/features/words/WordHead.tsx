import { WORD_TYPE_LABELS, type Article, type StoredWord, type WordType } from '@wortschatz/shared'

const ARTICLE_CLASS: Record<Article, string> = {
  der: 'bg-der-soft text-der-strong',
  die: 'bg-die-soft text-die-strong',
  das: 'bg-das-soft text-das-strong',
}

interface WordHeadProps {
  lemma: string
  type: WordType
  article?: Article | null
}

/**
 * The one line that says what the word is: the article badge for a noun (the
 * lemma itself never repeats it), the type badge for everything else.
 */
export function WordHead({ lemma, type, article }: WordHeadProps) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <span
        className={[
          'chip shrink-0',
          article ? ARTICLE_CLASS[article] : 'bg-surface-2 text-muted',
        ].join(' ')}
        aria-label={article ? `Article ${article}` : undefined}
      >
        {article ?? WORD_TYPE_LABELS[type]}
      </span>
      <h3 className="min-w-0 truncate text-lg font-semibold">{lemma}</h3>
    </div>
  )
}

/** Small facts above the meanings: forms a learner checks before reading on. */
export function WordMeta({ word }: { word: StoredWord }) {
  const chips: string[] = []

  if (word.type === 'noun') {
    chips.push(`Plural: ${word.details.plural}`)
    if (word.details.genitive) chips.push(`Genitive: ${word.details.genitive}`)
  }
  if (word.type === 'verb') {
    chips.push(`Präteritum: ${word.details.praeteritum}`)
    chips.push(`Partizip II: ${word.details.auxiliary} ${word.details.partizipPerfekt}`)
    if (word.details.isReflexive) chips.push('reflexive')
    if (word.details.isSeparable) chips.push('separable')
  }
  if (word.cefrLevel) chips.push(word.cefrLevel)
  if (word.meanings.length > 1) {
    chips.push(`${word.meanings.length} meanings`)
  }

  if (chips.length === 0) return null
  return (
    <div className="flex min-w-0 flex-wrap gap-1.5">
      {chips.map((text) => (
        <span key={text} className="chip bg-surface-2 text-muted">
          {text}
        </span>
      ))}
    </div>
  )
}
