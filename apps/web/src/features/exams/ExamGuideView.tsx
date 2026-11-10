import { ChatsCircle, Sparkle } from '@phosphor-icons/react'
import type { AiExamGuide } from '@wortschatz/shared'
import { moduleLabel } from './examUtils'

interface ExamGuideViewProps {
  guide: AiExamGuide
  onPractice: (theme: string) => void
  busyTheme: string | null
}

/** The AI theme guide: one expandable card per theme, questions on demand. */
export function ExamGuideView({ guide, onPractice, busyTheme }: ExamGuideViewProps) {
  return (
    <div className="space-y-3">
      <div className="card">
        <p className="muted-label">
          {guide.provider === 'goethe' ? 'Goethe-Institut' : 'ÖSD'} · {guide.level}
        </p>
        <h2 className="mt-1 text-xl font-bold">{guide.title}</h2>
        <p className="mt-2 text-sm text-muted">{guide.intro}</p>
        <p className="mt-3 rounded-control border border-border bg-surface-2 p-2 text-xs text-muted">
          {guide.disclaimer}
        </p>
      </div>

      <ul className="space-y-2">
        {guide.themes.map((theme, index) => (
          <li key={`${theme.title}-${index}`}>
            <details className="card" open={index === 0}>
              <summary className="cursor-pointer list-none">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-md font-bold">{theme.title}</span>
                  <span className="fa-inline text-sm text-muted">{theme.titleFa}</span>
                </div>
                <p className="mt-1 text-sm text-muted">{theme.summaryDe}</p>
              </summary>

              <div className="mt-3 space-y-3 border-t border-border pt-3">
                <p className="fa text-text">{theme.summaryFa}</p>
                <p className="text-sm">
                  <span className="muted-label mr-1">Warum?</span>
                  {theme.whyItMatters}
                </p>

                {theme.subtopics.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {theme.subtopics.map((subtopic) => (
                      <span key={subtopic} className="chip border border-border text-muted">
                        {subtopic}
                      </span>
                    ))}
                  </div>
                )}

                {theme.typicalTasks.length > 0 && (
                  <div>
                    <p className="muted-label mb-1">Typische Aufgaben</p>
                    <ul className="space-y-1">
                      {theme.typicalTasks.map((task, taskIndex) => (
                        <li key={taskIndex} className="text-sm">
                          <span className="chip mr-1 bg-accent-soft text-accent-strong">
                            {moduleLabel(task.module)}
                          </span>
                          {task.task}
                          {task.tip && <span className="block text-xs text-muted">{task.tip}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {theme.keyVocabulary.length > 0 && (
                  <div>
                    <p className="muted-label mb-1">Wortschatz</p>
                    <dl className="grid gap-x-3 gap-y-1 sm:grid-cols-2">
                      {theme.keyVocabulary.map((word) => (
                        <div key={word.de} className="flex items-baseline justify-between gap-2 text-sm">
                          <dt className="min-w-0 font-semibold">{word.de}</dt>
                          <dd className="fa-inline shrink-0 text-muted">{word.fa}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}

                {theme.redemittel.length > 0 && (
                  <div>
                    <p className="muted-label mb-1">Redemittel</p>
                    <ul className="space-y-1">
                      {theme.redemittel.map((phrase) => (
                        <li key={phrase.de} className="text-sm">
                          {phrase.de}
                          <span className="fa-inline ml-2 text-muted">{phrase.fa}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <button
                  type="button"
                  className="btn btn-primary w-full"
                  disabled={busyTheme !== null}
                  onClick={() => onPractice(theme.title)}
                >
                  {busyTheme === theme.title ? (
                    <>
                      <Sparkle size={16} /> Fragen werden geschrieben …
                    </>
                  ) : (
                    <>
                      <ChatsCircle size={16} /> Fragen zu diesem Thema üben
                    </>
                  )}
                </button>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </div>
  )
}
