import * as Dialog from '@radix-ui/react-dialog'
import { X } from '@phosphor-icons/react'
import { ARTICLES, CEFR_LEVELS, WORD_TYPES, type FilterState } from '@wortschatz/shared'

interface FilterSheetProps {
  open: boolean
  filters: FilterState
  onOpenChange: (open: boolean) => void
  onChange: (filters: FilterState) => void
  onClear: () => void
}

interface ChipOption<T extends string> {
  value: T
  label: string
}

function options<T extends string>(values: readonly T[]): ChipOption<T>[] {
  return values.map((value) => ({
    value,
    label: value.charAt(0).toUpperCase() + value.slice(1),
  }))
}

function ChipGroup<T extends string>({
  label,
  value,
  choices,
  onChange,
}: {
  label: string
  value: T
  choices: ChipOption<T>[]
  onChange: (value: T) => void
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="muted-label mb-2">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {choices.map((choice) => {
          const active = choice.value === value
          return (
            <button
              key={choice.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(choice.value)}
              className={[
                'chip min-h-9 border px-3 text-sm transition-colors',
                active
                  ? 'border-transparent bg-accent-soft text-accent-strong'
                  : 'border-border bg-surface text-muted hover:text-text',
              ].join(' ')}
            >
              {choice.label}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-control border border-border bg-surface px-3 py-2.5 text-left text-md"
    >
      {label}
      <span
        aria-hidden="true"
        className={[
          'relative h-6 w-11 shrink-0 rounded-full transition-colors',
          checked ? 'bg-accent' : 'bg-border',
        ].join(' ')}
      >
        <span
          className={[
            'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all',
            checked ? 'left-[22px]' : 'left-0.5',
          ].join(' ')}
        />
      </span>
    </button>
  )
}

/** Bottom sheet (phone) / centred dialog (desktop) holding every Library filter. */
export function FilterSheet({ open, filters, onOpenChange, onChange, onClear }: FilterSheetProps) {
  const patch = (next: Partial<FilterState>) => onChange({ ...filters, ...next })

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Content className="sheet fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] w-full overflow-y-auto rounded-t-2xl border border-border bg-surface p-5 shadow-card focus:outline-none md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:w-[min(560px,92vw)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-card">
          <div className="mb-4 flex items-center justify-between gap-3">
            <Dialog.Title className="text-lg font-bold">Filters</Dialog.Title>
            <Dialog.Close className="icon-btn" aria-label="Close filters">
              <X size={20} />
            </Dialog.Close>
          </div>

          <div className="space-y-5">
            <ChipGroup
              label="Word type"
              value={filters.type}
              choices={[{ value: 'all', label: 'Any type' }, ...options(WORD_TYPES)]}
              onChange={(type) => patch({ type })}
            />
            <ChipGroup
              label="Article"
              value={filters.article}
              choices={[{ value: 'all', label: 'Any article' }, ...options(ARTICLES)]}
              onChange={(article) => patch({ article })}
            />
            <ChipGroup
              label="Learning status"
              value={filters.known}
              choices={[
                { value: 'all', label: 'Everything' },
                { value: 'unknown', label: 'Still learning' },
                { value: 'known', label: 'Known' },
              ]}
              onChange={(known) => patch({ known })}
            />
            <ChipGroup
              label="CEFR level"
              value={filters.cefr}
              choices={[{ value: 'all', label: 'Any level' }, ...options(CEFR_LEVELS)]}
              onChange={(cefr) => patch({ cefr })}
            />
            <div className="space-y-2">
              <Toggle
                label="Starred words only"
                checked={filters.importantOnly}
                onChange={(importantOnly) => patch({ importantOnly })}
              />
              <Toggle
                label="Multiple meanings only"
                checked={filters.multiMeaningOnly}
                onChange={(multiMeaningOnly) => patch({ multiMeaningOnly })}
              />
            </div>
          </div>

          <div className="mt-5 flex gap-2">
            <button type="button" className="btn btn-outline flex-1" onClick={onClear}>
              Clear all
            </button>
            <Dialog.Close asChild>
              <button type="button" className="btn btn-primary flex-1">
                Show words
              </button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
