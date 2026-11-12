import type { CefrLevel, ReadingPrefetchAheadWords } from '@wortschatz/shared'
import { CEFR_LEVELS, READING_PREFETCH_AHEAD_OPTIONS } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { SelectField } from '../../components/ui/FormField'
import { Toggle } from '../../components/ui/Toggle'
import {
  setReadingPrefetch,
  setReadingPrefetchAheadWords,
  setReadingPrefetchMinLevel,
} from './settingsSlice'

const LEVEL_OPTIONS: { value: CefrLevel; label: string }[] = CEFR_LEVELS.map((level) => ({
  value: level,
  label: level,
}))

const AHEAD_OPTIONS = READING_PREFETCH_AHEAD_OPTIONS.map((words) => ({
  value: String(words),
  label: `${words} words ahead`,
}))

/** Reading-room behaviour: how generated texts warm their tap meanings. */
export function ReadingSection() {
  const dispatch = useAppDispatch()
  const settings = useAppSelector((state) => state.settings)

  return (
    <div className="space-y-3">
      <section className="card" aria-labelledby="settings-reading-prefetch">
        <h2 id="settings-reading-prefetch" className="muted-label mb-3">
          Reading practice
        </h2>
        <Toggle
          label="Prefetch upcoming reading words"
          checked={settings.readingPrefetch}
          onChange={(checked) => dispatch(setReadingPrefetch(checked))}
        />
        <p className="mt-1 text-xs text-muted">
          Warms the Persian meaning of words just ahead in a generated text, so a tap opens from
          cache instead of waiting for Gemini. Prefetch pauses whenever an interactive lookup is
          pending.
        </p>
        {settings.readingPrefetch && (
          <>
            <div className="mt-3">
              <SelectField
                label="Prefetch from level"
                value={settings.readingPrefetchMinLevel}
                options={LEVEL_OPTIONS}
                onChange={(value) => dispatch(setReadingPrefetchMinLevel(value as CefrLevel))}
              />
            </div>
            <div className="mt-3">
              <SelectField
                label="Keep this many words ready"
                value={String(settings.readingPrefetchAheadWords)}
                options={AHEAD_OPTIONS}
                onChange={(value) =>
                  dispatch(setReadingPrefetchAheadWords(Number(value) as ReadingPrefetchAheadWords))
                }
              />
            </div>
          </>
        )}
      </section>
    </div>
  )
}
