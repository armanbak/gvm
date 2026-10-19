import { useState } from 'react'
import { ArrowCounterClockwise, BookmarkSimple, CheckCircle } from '@phosphor-icons/react'
import type { AiGrammarInvalid, AiGrammarResponse } from '@wortschatz/shared'
import { copyText } from '../import/copyText'
import { Toast } from '../../components/ui/Toast'
import { GrammarQuiz } from './GrammarQuiz'

interface GrammarResultProps {
  grammar: AiGrammarResponse
  invalid: AiGrammarInvalid[]
  topic: string
  saving: boolean
  saved: boolean
  onSave: () => void
  onReset: () => void
}

/**
 * The tutor's answer: simple German explanation, formation, usage, examples,
 * comparison with easily confused grammars, pitfalls, and the quiz.
 * The whole explanation (quiz included) is what gets saved.
 */
export function GrammarResult({
  grammar,
  invalid,
  topic,
  saving,
  saved,
  onSave,
  onReset,
}: GrammarResultProps) {
  const [toast, setToast] = useState<string | null>(null)
  const highlightKey = (part: string) => `grammar:${topic}:${part}`

  return (
    <div className="space-y-3" aria-label="Grammar explanation">
      <section
        className="card"
        aria-label="Erklärung"
        data-selectable
        data-highlight-key={highlightKey('explanation')}
      >
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold">{grammar.title}</h2>
          <span className="chip bg-accent-soft text-accent-strong">{grammar.level}</span>
        </div>
        <p className="mt-2 text-md leading-relaxed">{grammar.explanationSimple}</p>
      </section>

      {grammar.formation.length > 0 && (
        <section
          className="card"
          aria-label="Bildung"
          data-selectable
          data-highlight-key={highlightKey('formation')}
        >
          <h2 className="muted-label">Bildung</h2>
          <ul className="mt-2 space-y-1.5">
            {grammar.formation.map((line, index) => (
              <li key={index} className="text-md">
                <span className="mr-2 text-accent-strong">•</span>
                {line}
              </li>
            ))}
          </ul>
        </section>
      )}

      {grammar.usage.length > 0 && (
        <section
          className="card"
          aria-label="Verwendung"
          data-selectable
          data-highlight-key={highlightKey('usage')}
        >
          <h2 className="muted-label">Verwendung</h2>
          <ul className="mt-2 space-y-1.5">
            {grammar.usage.map((line, index) => (
              <li key={index} className="text-md">
                <span className="mr-2 text-accent-strong">•</span>
                {line}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        className="card"
        aria-label="Beispiele"
        data-selectable
        data-highlight-key={highlightKey('examples')}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="muted-label">Beispiele</h2>
          <button
            type="button"
            className="btn btn-ghost px-3 py-1 text-sm"
            onClick={() => {
              const all = grammar.examples.map((example) => example.de).join('\n')
              void copyText(all).then((ok) =>
                setToast(ok ? 'Beispiele kopiert.' : 'Kopieren ging nicht — markiere den Text von Hand.'),
              )
            }}
          >
            Copy
          </button>
        </div>
        <ul className="mt-2 space-y-2">
          {grammar.examples.map((example, index) => (
            <li key={index} className="rounded-control bg-surface-2 px-3 py-2">
              <p className="text-md font-medium">{example.de}</p>
              {example.note && <p className="mt-0.5 text-base text-muted">{example.note}</p>}
            </li>
          ))}
        </ul>
      </section>

      {grammar.compare.length > 0 && (
        <section
          className="card"
          aria-label="Nicht verwechseln"
          data-selectable
          data-highlight-key={highlightKey('compare')}
        >
          <h2 className="muted-label">Nicht verwechseln — ähnlich, aber anders</h2>
          <ul className="mt-2 space-y-2">
            {grammar.compare.map((entry, index) => (
              <li key={index} className="rounded-control border border-border p-3">
                <p className="font-semibold text-accent-strong">{entry.topic}</p>
                <p className="mt-1 text-base">{entry.difference}</p>
                <p className="mt-2 text-base">
                  <span className="font-semibold text-success-strong">{entry.exampleDe}</span>
                  {' ↔ '}
                  <span className="text-muted">{entry.exampleContrastDe}</span>
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {grammar.pitfalls.length > 0 && (
        <section
          className="card"
          aria-label="Achtung"
          data-selectable
          data-highlight-key={highlightKey('pitfalls')}
        >
          <h2 className="muted-label">Achtung — typische Fehler</h2>
          <ul className="mt-2 space-y-1.5">
            {grammar.pitfalls.map((line, index) => (
              <li key={index} className="text-md">
                <span className="mr-2 text-danger">!</span>
                {line}
              </li>
            ))}
          </ul>
        </section>
      )}

      <GrammarQuiz quiz={grammar.quiz} />

      {invalid.length > 0 && (
        <details className="rounded-control border border-border bg-surface-2 p-3">
          <summary className="cursor-pointer text-base font-semibold">
            {invalid.length} {invalid.length === 1 ? 'Teil' : 'Teile'} konnten nicht gezeigt werden
          </summary>
          <ul className="mt-2 space-y-1.5">
            {invalid.map((entry, position) => (
              <li key={`${entry.index}-${position}`} className="text-base">
                Teil {entry.index + 1}: {entry.message}
              </li>
            ))}
          </ul>
        </details>
      )}

      {saved ? (
        <p role="status" className="card flex items-center gap-2 text-success-strong">
          <CheckCircle size={20} weight="fill" />
          Gespeichert — du findest „{topic}“ im Tab „Gespeichert“.
        </p>
      ) : (
        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={saving}
          onClick={onSave}
        >
          <BookmarkSimple size={18} weight="bold" />
          {saving ? 'Speichern…' : 'Erklärung speichern'}
        </button>
      )}

      <button type="button" className="btn btn-outline w-full" onClick={onReset}>
        <ArrowCounterClockwise size={18} weight="bold" />
        Andere Grammatik fragen
      </button>
      <Toast message={toast} onExpire={() => setToast(null)} />
    </div>
  )
}
