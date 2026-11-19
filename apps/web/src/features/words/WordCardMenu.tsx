import * as Menu from '@radix-ui/react-dropdown-menu'
import {
  ArrowsLeftRight,
  CheckCircle,
  Circle,
  ClipboardText,
  DotsThreeVertical,
  ListPlus,
  PencilSimple,
  PlusCircle,
  Sparkle,
  Star,
  Trash,
  TrashSimple,
  X,
} from '@phosphor-icons/react'
import type { StoredWord } from '@wortschatz/shared'

/** Everything a card can ask the page to do, so the page owns every mutation. */
export type WordCardAction =
  | 'edit'
  | 'regenerate'
  | 'star'
  | 'known'
  | 'move'
  | 'copyToSection'
  | 'removeFromSection'
  | 'smartDelete'
  | 'deleteAll'
  | 'deriveNoun'
  | 'deriveVerb'
  | 'copyWord'

interface WordCardMenuProps {
  word: StoredWord
  /** Only meaningful inside a section; otherwise "remove" would do nothing. */
  inSection: boolean
  /** Inside a category: move leaves the viewed category instead of everything. */
  inCategory?: boolean
  onAction: (action: WordCardAction, word: StoredWord) => void
}

const ITEM =
  'flex cursor-pointer select-none items-center gap-2 rounded-[9px] px-3 py-2 text-sm font-medium outline-none data-[highlighted]:bg-surface-2'

function Item({
  action,
  word,
  onAction,
  children,
  danger,
}: {
  action: WordCardAction
  word: StoredWord
  onAction: WordCardMenuProps['onAction']
  children: React.ReactNode
  danger?: boolean
}) {
  return (
    <Menu.Item
      className={`${ITEM} ${danger ? 'text-danger' : ''}`}
      onSelect={() => onAction(action, word)}
    >
      {children}
    </Menu.Item>
  )
}

/** The three dots: every per-word shortcut, in one place, on every screen. */
export function WordCardMenu({ word, inSection, inCategory, onAction }: WordCardMenuProps) {
  const known = word.knownStatus === 'known'
  return (
    // Non-modal: opening the menu must not hide the page scrollbar.
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        <button
          type="button"
          className="icon-btn h-9 w-9"
          aria-label={`Actions for ${word.lemma}`}
          aria-haspopup="menu"
        >
          <DotsThreeVertical size={20} weight="bold" />
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          sideOffset={6}
          align="end"
          className="z-50 max-h-[70vh] min-w-56 overflow-y-auto rounded-card border border-border bg-surface p-1 shadow-card"
        >
          <Item action="edit" word={word} onAction={onAction}>
            <PencilSimple size={16} weight="bold" />
            Edit
          </Item>
          <Item action="regenerate" word={word} onAction={onAction}>
            <Sparkle size={16} weight="bold" />
            Regenerate with AI
          </Item>
          <Item action="star" word={word} onAction={onAction}>
            <Star size={16} weight="bold" />
            {word.isImportant ? 'Mark unimportant' : 'Mark important'}
          </Item>
          <Item action="known" word={word} onAction={onAction}>
            {known ? <Circle size={16} weight="bold" /> : <CheckCircle size={16} weight="bold" />}
            {known ? 'Mark unknown' : 'Mark known'}
          </Item>

          <Menu.Separator className="my-1 h-px bg-border" />

          {(inSection || inCategory) && (
            <Item action="move" word={word} onAction={onAction}>
              <ArrowsLeftRight size={16} weight="bold" />
              Move to section
            </Item>
          )}
          <Item action="copyToSection" word={word} onAction={onAction}>
            <ListPlus size={16} weight="bold" />
            Copy to section
          </Item>
          {inSection && (
            <Item action="removeFromSection" word={word} onAction={onAction}>
              <X size={16} weight="bold" />
              Remove from this section
            </Item>
          )}

          <Menu.Separator className="my-1 h-px bg-border" />

          <Item action="smartDelete" word={word} onAction={onAction}>
            <TrashSimple size={16} weight="bold" />
            Smart delete
          </Item>
          <Item action="deleteAll" word={word} onAction={onAction} danger>
            <Trash size={16} weight="bold" />
            Delete everywhere
          </Item>

          <Menu.Separator className="my-1 h-px bg-border" />

          {word.type === 'verb' && (
            <Item action="deriveNoun" word={word} onAction={onAction}>
              <PlusCircle size={16} weight="bold" />
              Create noun from this verb
            </Item>
          )}
          {word.type === 'noun' && (
            <Item action="deriveVerb" word={word} onAction={onAction}>
              <PlusCircle size={16} weight="bold" />
              Create verb from this noun
            </Item>
          )}
          <Item action="copyWord" word={word} onAction={onAction}>
            <ClipboardText size={16} weight="bold" />
            Copy word
          </Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
