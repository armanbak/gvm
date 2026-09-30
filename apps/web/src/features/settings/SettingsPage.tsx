import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { setTheme } from './settingsSlice'
import type { ThemeChoice } from '@wortschatz/shared'
import { PageHeader } from '../../components/ui/PageHeader'
import { SegmentedControl } from '../../components/ui/SegmentedControl'

const THEME_OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
]

/** User preferences: appearance, Persian visibility, AI defaults and account. */
export default function SettingsPage() {
  const dispatch = useAppDispatch()
  const theme = useAppSelector((s) => s.settings.theme)

  return (
    <>
      <PageHeader title="Settings" description="Appearance, AI and your data." />

      <section className="card mb-3" aria-labelledby="settings-appearance">
        <h2 id="settings-appearance" className="muted-label mb-3">
          Appearance
        </h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-md">Theme</span>
          <SegmentedControl
            name="theme"
            label="Theme"
            options={THEME_OPTIONS}
            value={theme}
            onChange={(value) => dispatch(setTheme(value))}
          />
        </div>
      </section>
    </>
  )
}
