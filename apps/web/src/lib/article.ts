import type { Article } from '@wortschatz/shared'

type Variant = 'text' | 'badge' | 'rule'

const TEXT: Record<Article, string> = {
  der: 'text-der-strong',
  die: 'text-die-strong',
  das: 'text-das-strong',
}

const BADGE: Record<Article, string> = {
  der: 'bg-der-soft text-der-strong',
  die: 'bg-die-soft text-die-strong',
  das: 'bg-das-soft text-das-strong',
}

const RULE: Record<Article, string> = {
  der: 'border-l-[3px] border-l-der-strong',
  die: 'border-l-[3px] border-l-die-strong',
  das: 'border-l-[3px] border-l-das-strong',
}

/**
 * One place decides what an article looks like: blue `der`, red `die`, green
 * `das`. The strong tone is the one that clears WCAG AA on white and on its own
 * soft background, so letters, chips and the edge of a noun card all use it.
 */
export function articleClass(
  article: Article | null | undefined,
  variant: Variant = 'text',
): string {
  if (!article) return ''
  if (variant === 'badge') return BADGE[article]
  if (variant === 'rule') return RULE[article]
  return TEXT[article]
}

const LEADING_ARTICLE = /^(der|die|das)\s+/i

/**
 * Lab/AI cards render the article badge separately (like WordHead), but the
 * model sometimes returns the article inside the lemma ("die Frau"). Strip it
 * for nouns so the badge + lemma never read "die die Frau". The stored word
 * is already stripped on save by `nounLemma`, so Library never hits this.
 */
export function displayLemma(lemma: string, type: string): string {
  if (type !== 'noun') return lemma
  return lemma.replace(LEADING_ARTICLE, '')
}
