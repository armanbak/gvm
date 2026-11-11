interface ToggleProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

/** Accessible on/off switch used by the filter sheet and the word editor. */
export function Toggle({ label, checked, onChange }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-control border border-border bg-surface px-3 py-2.5 text-left text-md transition-colors hover:border-border-strong"
    >
      {label}
      <span
        aria-hidden="true"
        className={[
          'toggle-track relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200',
          checked ? 'bg-accent shadow-[0_0_0_3px_var(--accent-glow)]' : 'bg-border',
        ].join(' ')}
        data-checked={checked}
      >
        <span
          className={[
            'toggle-knob absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all duration-200',
            checked ? 'left-[22px]' : 'left-0.5',
          ].join(' ')}
        />
      </span>
    </button>
  )
}
