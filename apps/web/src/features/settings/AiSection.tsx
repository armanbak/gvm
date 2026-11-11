import type { ExampleLength, LemmaForm, PromptVersion, ThinkingLevel } from '@wortschatz/shared'
import { GEMINI_MODELS } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { SelectField } from '../../components/ui/FormField'
import { Toggle } from '../../components/ui/Toggle'
import {
  setAiBatchSize,
  setAskForProofread,
  setDefaultModel,
  setExampleLength,
  setExamplesPerMeaning,
  setExplanationSentences,
  setFlexibleFields,
  setLemmaForm,
  setPromptVersion,
  setTemperature,
  setThinkingLevel,
} from './settingsSlice'

const LEMMA_FORM_OPTIONS: { value: LemmaForm; label: string }[] = [
  { value: 'input', label: 'As typed' },
  { value: 'infinitive', label: 'Verbs as infinitive' },
  { value: 'base', label: 'Everything as base form' },
]

const BATCH_SIZE_OPTIONS = [
  { value: '3', label: '3 words (safest)' },
  { value: '5', label: '5 words' },
]

const EXAMPLE_COUNT_OPTIONS = [
  { value: '2', label: '2 examples' },
  { value: '3', label: '3 examples' },
  { value: '4', label: '4 examples' },
]

const EXAMPLE_LENGTH_OPTIONS = [
  { value: 'short', label: 'Short (8–12 words)' },
  { value: 'medium', label: 'Medium (10–20 words)' },
  { value: 'long', label: 'Long (15–30 words)' },
]

const EXPLANATION_OPTIONS = [
  { value: '1', label: '1 sentence' },
  { value: '2', label: '2 sentences' },
  { value: '3', label: '3 sentences' },
]

const TEMPERATURE_OPTIONS = [
  { value: '0', label: '0 (exact)' },
  { value: '0.1', label: '0.1' },
  { value: '0.2', label: '0.2 (precise)' },
  { value: '0.3', label: '0.3' },
  { value: '0.5', label: '0.5 (balanced)' },
  { value: '0.7', label: '0.7' },
  { value: '1', label: '1 (creative)' },
]

const THINKING_OPTIONS: { value: ThinkingLevel; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
]

const PROMPT_OPTIONS: { value: PromptVersion; label: string }[] = [
  { value: 'detailed', label: 'Detailed' },
  { value: 'classic', label: 'Classic' },
]

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({
  value: model.id,
  label: model.label,
}))

/** AI defaults: model, prompt shape and how much the model may think. */
export function AiSection() {
  const dispatch = useAppDispatch()
  const settings = useAppSelector((state) => state.settings)

  return (
    <section className="card" aria-labelledby="settings-ai">
      <h2 id="settings-ai" className="muted-label mb-3">
        AI
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-md">Prompt version</span>
        <SegmentedControl
          name="prompt-version"
          label="Prompt version"
          options={PROMPT_OPTIONS}
          value={settings.promptVersion}
          onChange={(value) => dispatch(setPromptVersion(value))}
        />
      </div>
      <div className="mt-3">
        <SelectField
          label="Default model"
          value={settings.defaultModel}
          options={MODEL_OPTIONS}
          onChange={(value) => dispatch(setDefaultModel(value))}
        />
      </div>
      <div className="mt-3">
        <SelectField
          label="Words per AI request"
          value={String(settings.aiBatchSize)}
          options={BATCH_SIZE_OPTIONS}
          onChange={(value) => dispatch(setAiBatchSize(Number(value)))}
        />
      </div>
      {settings.promptVersion === 'detailed' && (
        <>
          <div className="mt-3">
            <SelectField
              label="Examples per meaning"
              value={String(settings.examplesPerMeaning)}
              options={EXAMPLE_COUNT_OPTIONS}
              onChange={(value) => dispatch(setExamplesPerMeaning(Number(value) as 2 | 3 | 4))}
            />
          </div>
          <div className="mt-3">
            <SelectField
              label="Example length"
              value={settings.exampleLength}
              options={EXAMPLE_LENGTH_OPTIONS}
              onChange={(value) => dispatch(setExampleLength(value as ExampleLength))}
            />
          </div>
          <div className="mt-3">
            <SelectField
              label="Explanation length"
              value={String(settings.explanationSentences)}
              options={EXPLANATION_OPTIONS}
              onChange={(value) => dispatch(setExplanationSentences(Number(value) as 1 | 2 | 3))}
            />
          </div>
        </>
      )}
      <div className="mt-3">
        <SelectField
          label="AI temperature"
          value={String(settings.temperature)}
          options={TEMPERATURE_OPTIONS}
          onChange={(value) => dispatch(setTemperature(Number(value)))}
        />
      </div>
      <div className="mt-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-md">AI thinking</span>
          <SegmentedControl
            name="thinking-level"
            label="AI thinking"
            options={THINKING_OPTIONS}
            value={settings.thinkingLevel}
            onChange={(value) => dispatch(setThinkingLevel(value))}
          />
        </div>
      </div>
      <div className="mt-3">
        <Toggle
          label="Ask Gemini to proofread what I write"
          checked={settings.askForProofread}
          onChange={(checked) => dispatch(setAskForProofread(checked))}
        />
      </div>
      <div className="mt-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-md">Word form from AI</span>
          <SegmentedControl
            name="lemma-form"
            label="Word form from AI"
            options={LEMMA_FORM_OPTIONS}
            value={settings.lemmaForm}
            onChange={(value) => dispatch(setLemmaForm(value))}
          />
        </div>
      </div>
      <div className="mt-3">
        <Toggle
          label="Accept empty fields from AI"
          checked={settings.flexibleFields}
          onChange={(checked) => dispatch(setFlexibleFields(checked))}
        />
      </div>
    </section>
  )
}
