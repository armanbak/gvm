import * as Menu from '@radix-ui/react-dropdown-menu'
import { ListPlus, Sparkle } from '@phosphor-icons/react'
import { recombineSeparableVerb } from '@wortschatz/shared'

interface WordToken {
  key: string
  leading: string
  word: string
  trailing: string
}

/** Splits cue text into clickable words, keeping punctuation unclickable. */
export function tokenize(text: string): WordToken[] {
  const tokens: WordToken[] = []
  let index = 0
  for (const chunk of text.split(/(\s+)/)) {
    if (!chunk) continue
    if (/^\s+$/.test(chunk)) {
      tokens.push({ key: `s${index}`, leading: '', word: '', trailing: chunk })
      index += 1
      continue
    }
    const match = /^([^\p{L}\p{N}]*)([\p{L}\p{N}][\p{L}\p{N}'’-]*)([^\p{L}\p{N}]*)$/u.exec(chunk)
    if (match) {
      tokens.push({ key: `w${index}`, leading: match[1] ?? '', word: match[2] ?? '', trailing: match[3] ?? '' })
    } else {
      tokens.push({ key: `p${index}`, leading: '', word: '', trailing: chunk })
    }
    index += 1
  }
  return tokens
}

interface SubtitleTextProps {
  text: string
  /** The cue plus its neighbours: lookup context and separable detection. */
  sentence: string
  onLookup: (selection: string, sentence: string) => void
  onQueue: (surface: string, sentence: string) => void
}

const ITEM =
  'flex cursor-pointer select-none items-center gap-2 rounded-[9px] px-3 py-2 text-sm font-medium outline-none data-[highlighted]:bg-surface-2'

/**
 * One cue as tappable words. Tapping a word offers instant meaning lookup or
 * queueing; split separable verbs ("fange … an") are recombined before the
 * lookup, with the sentence as context so the AI can overrule a bad guess.
 */
export function SubtitleText({ text, sentence, onLookup, onQueue }: SubtitleTextProps) {
  return (
    <span className="min-w-0">
      {tokenize(text).map((token) => {
        if (!token.word) return <span key={token.key}>{token.trailing || ' '}</span>
        const recombined = recombineSeparableVerb(token.word, sentence)
        const split = recombined !== token.word
        return (
          <span key={token.key}>
            {token.leading}
            <Menu.Root>
              <Menu.Trigger asChild>
                <button
                  type="button"
                  className="rounded px-0.5 font-medium underline decoration-dotted decoration-muted underline-offset-4 hover:bg-surface-2 hover:no-underline"
                  aria-label={`Look up ${token.word}`}
                >
                  {token.word}
                </button>
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content
                  sideOffset={6}
                  align="start"
                  className="z-50 min-w-48 rounded-card border border-border bg-surface p-1 shadow-card"
                >
                  <Menu.Item
                    className={ITEM}
                    onSelect={() => onLookup(split ? recombined : token.word, sentence)}
                  >
                    <Sparkle size={16} weight="bold" />
                    {split ? `Meaning: ${recombined}` : 'Meaning'}
                  </Menu.Item>
                  <Menu.Item className={ITEM} onSelect={() => onQueue(token.word, sentence)}>
                    <ListPlus size={16} weight="bold" />
                    Add to queue
                  </Menu.Item>
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
            {token.trailing}
          </span>
        )
      })}
    </span>
  )
}
