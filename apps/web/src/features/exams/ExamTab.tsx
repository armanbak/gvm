import { useState } from 'react'
import {
  BookmarkSimple,
  ChatsCircle,
  Trash,
  WarningCircle,
} from '@phosphor-icons/react'
import {
  EXAM_LEVELS,
  EXAM_MODULES,
  EXAM_MODULE_LABELS,
  EXAM_PROVIDERS,
  EXAM_PROVIDER_LABELS,
  GEMINI_MODELS,
  type AiExamGuide,
  type AiExamPack,
  type ExamLevel,
  type ExamModule,
  type ExamProvider,
  type SavedExamGuide,
  type SavedExamPack,
} from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { SelectField } from '../../components/ui/FormField'
import { Spinner } from '../../components/ui/Spinner'
import { detailsFor, type AiFailureDetails } from '../account/apiError'
import {
  useDeleteExamGuideMutation,
  useDeleteExamPackMutation,
  useGenerateExamGuideMutation,
  useGenerateExamQuestionsMutation,
  useListExamGuidesQuery,
  useListExamPacksQuery,
  useSaveExamGuideMutation,
  useSaveExamPackMutation,
} from '../api/apiSlice'
import { ExamGuideView } from './ExamGuideView'
import { ExamQuestions } from './ExamQuestions'

const MODEL_OPTIONS = GEMINI_MODELS.map((model) => ({ value: model.id, label: model.label }))
const MODULE_OPTIONS = [
  { value: '', label: 'Alle Module' },
  ...EXAM_MODULES.map((module) => ({ value: module, label: EXAM_MODULE_LABELS[module] })),
]

type Confirm = { kind: 'guide' | 'pack'; id: string } | null

/**
 * Exam preparation: an AI practice guide to typical Goethe/ÖSD themes, then
 * original questions per theme. Saved guides and packs are stored as JSON, so
 * reopening one never calls the model again.
 */
export function ExamTab() {
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const [generateGuide, guideState] = useGenerateExamGuideMutation()
  const [generateQuestions, questionState] = useGenerateExamQuestionsMutation()
  const [saveGuide, saveGuideState] = useSaveExamGuideMutation()
  const [savePack, savePackState] = useSaveExamPackMutation()
  const [deleteGuide] = useDeleteExamGuideMutation()
  const [deletePack] = useDeleteExamPackMutation()

  const savedGuides = useListExamGuidesQuery()
  const savedPacks = useListExamPacksQuery()

  const [provider, setProvider] = useState<ExamProvider>('goethe')
  const [level, setLevel] = useState<ExamLevel>('B1')
  const [module, setModule] = useState('')
  const [model, setModel] = useState(defaultModel)

  const [guide, setGuide] = useState<AiExamGuide | null>(null)
  const [guideId, setGuideId] = useState<string | null>(null)
  const [guideSaved, setGuideSaved] = useState(false)
  const [guideError, setGuideError] = useState<AiFailureDetails | null>(null)

  const [pack, setPack] = useState<AiExamPack | null>(null)
  const [packId, setPackId] = useState<string | null>(null)
  const [packSaved, setPackSaved] = useState(false)
  const [busyTheme, setBusyTheme] = useState<string | null>(null)
  const [questionError, setQuestionError] = useState<AiFailureDetails | null>(null)

  const [confirm, setConfirm] = useState<Confirm>(null)
  const [deleting, setDeleting] = useState(false)

  async function askGuide(): Promise<void> {
    setGuideError(null)
    setQuestionError(null)
    setPack(null)
    setPackId(null)
    setPackSaved(false)
    setGuideId(null)
    setGuideSaved(false)
    try {
      const answer = await generateGuide({
        examProvider: provider,
        examLevel: level,
        ...(module ? { examModule: module as ExamModule } : {}),
        model,
      }).unwrap()
      setGuide(answer.guide)
    } catch (error) {
      setGuideError(
        detailsFor(error, 'Der Prüfungs-Guide konnte nicht erstellt werden. Versuch es noch einmal.'),
      )
    }
  }

  async function askQuestions(theme: string): Promise<void> {
    if (!guide) return
    setBusyTheme(theme)
    setQuestionError(null)
    setPack(null)
    setPackId(null)
    setPackSaved(false)
    try {
      const answer = await generateQuestions({
        examProvider: guide.provider,
        examLevel: guide.level,
        examTheme: theme,
        ...(module ? { examModule: module as ExamModule } : {}),
        questionCount: 8,
        model,
      }).unwrap()
      setPack(answer.pack)
    } catch (error) {
      setQuestionError(
        detailsFor(error, 'Die Fragen konnten nicht erstellt werden. Versuch es noch einmal.'),
      )
    } finally {
      setBusyTheme(null)
    }
  }

  async function storeGuide(): Promise<void> {
    if (!guide || saveGuideState.isLoading) return
    try {
      const answer = await saveGuide({ guide }).unwrap()
      setGuideId(answer.guide.id)
      setGuideSaved(true)
    } catch {
      setGuideError({ message: 'Der Guide konnte nicht gespeichert werden.' })
    }
  }

  async function storePack(): Promise<void> {
    if (!pack || savePackState.isLoading) return
    try {
      const answer = await savePack({ guideId, pack }).unwrap()
      setPackId(answer.pack.id)
      setPackSaved(true)
    } catch {
      setQuestionError({ message: 'Das Fragenset konnte nicht gespeichert werden.' })
    }
  }

  function openGuide(entry: SavedExamGuide): void {
    setGuide(entry.guide)
    setGuideId(entry.id)
    setGuideSaved(true)
    setProvider(entry.provider)
    setLevel(entry.level)
    setPack(null)
    setPackId(null)
    setPackSaved(false)
    setGuideError(null)
    setQuestionError(null)
  }

  function openPack(entry: SavedExamPack): void {
    setPack(entry.pack)
    setPackId(entry.id)
    setPackSaved(true)
    setQuestionError(null)
  }

  async function remove(): Promise<void> {
    if (!confirm || deleting) return
    setDeleting(true)
    try {
      if (confirm.kind === 'guide') {
        await deleteGuide(confirm.id).unwrap()
        if (guideId === confirm.id) {
          setGuideId(null)
          setGuideSaved(false)
        }
      } else {
        await deletePack(confirm.id).unwrap()
        if (packId === confirm.id) {
          setPackId(null)
          setPackSaved(false)
        }
      }
      setConfirm(null)
    } finally {
      setDeleting(false)
    }
  }

  const guides = savedGuides.data?.guides ?? []
  const packs = savedPacks.data?.packs ?? []

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div>
          <p className="text-md font-bold">Prüfungstraining</p>
          <p className="mt-0.5 text-sm text-muted">
            Erstelle einen Lern-Guide zu typischen Themen und übe danach mit Fragen dazu.
          </p>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <span className="muted-label mb-1 block">Prüfung</span>
            <div className="flex gap-1">
              {EXAM_PROVIDERS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`btn flex-1 py-2 text-sm ${
                    provider === value ? 'btn-primary' : 'btn-outline'
                  }`}
                  aria-pressed={provider === value}
                  onClick={() => setProvider(value)}
                >
                  {EXAM_PROVIDER_LABELS[value]}
                </button>
              ))}
            </div>
          </div>
          <SelectField
            label="Niveau"
            value={level}
            onChange={(value) => setLevel(value as ExamLevel)}
            options={EXAM_LEVELS.map((value) => ({ value, label: value }))}
          />
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <SelectField
            label="Schwerpunkt"
            value={module}
            onChange={setModule}
            options={MODULE_OPTIONS}
          />
          <SelectField label="Model" value={model} onChange={setModel} options={MODEL_OPTIONS} />
        </div>

        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={guideState.isLoading}
          onClick={() => void askGuide()}
        >
          {guideState.isLoading ? <Spinner size={18} /> : <BookmarkSimple size={18} />}
          {guideState.isLoading ? 'Themen werden gesammelt …' : 'Themen-Guide erstellen'}
        </button>

        <p className="flex gap-2 rounded-control border border-border bg-surface-2 p-2 text-xs text-muted">
          <WarningCircle size={18} className="mt-0.5 shrink-0" />
          KI-generiertes Übungsmaterial zur Orientierung — keine offizielle Themenliste und keine
          echten Prüfungsfragen von Goethe-Institut oder ÖSD.
        </p>

        {guideError && (
          <div role="alert" className="field-error">
            {guideError.message}
          </div>
        )}
      </div>

      {guideState.isLoading && (
        <div className="card space-y-2" role="status" aria-label="Guide wird erstellt">
          {[0, 1, 2].map((row) => (
            <div key={row} className="space-y-2">
              <div className="h-5 w-2/5 animate-pulse rounded-control bg-surface-2" />
              <div className="h-4 w-full animate-pulse rounded-control bg-surface-2" />
              <div className="h-4 w-3/4 animate-pulse rounded-control bg-surface-2" />
            </div>
          ))}
        </div>
      )}

      {guide && (
        <>
          <ExamGuideView guide={guide} onPractice={(theme) => void askQuestions(theme)} busyTheme={busyTheme} />
          <div className="card">
            <button
              type="button"
              className="btn btn-outline w-full"
              disabled={saveGuideState.isLoading || guideSaved}
              onClick={() => void storeGuide()}
            >
              {guideSaved ? 'Guide gespeichert' : 'Guide speichern'}
            </button>
          </div>
        </>
      )}

      {questionError && (
        <div role="alert" className="field-error">
          {questionError.message}
        </div>
      )}

      {questionState.isLoading && (
        <div className="card flex items-center justify-center gap-2 py-10" role="status">
          <Spinner size={22} /> Fragen werden geschrieben …
        </div>
      )}

      {pack && (
        <ExamQuestions
          pack={pack}
          onSave={packId ? undefined : () => void storePack()}
          saving={savePackState.isLoading}
          saved={packSaved && packId !== null}
        />
      )}

      <section aria-labelledby="saved-guides-heading" className="space-y-2">
        <h3 id="saved-guides-heading" className="text-lg font-bold">
          Gespeicherte Guides
        </h3>
        {savedGuides.isLoading && (
          <div className="flex justify-center py-6" role="status">
            <Spinner size={22} />
          </div>
        )}
        {!savedGuides.isLoading && guides.length === 0 && (
          <EmptyState icon={BookmarkSimple} title="Noch kein Guide gespeichert">
            Erstelle oben einen Guide und speichere ihn — dann kannst du später ohne neue
            KI-Anfrage weiterlernen.
          </EmptyState>
        )}
        <ul className="space-y-2">
          {guides.map((entry) => (
            <li key={entry.id} className="card flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => openGuide(entry)}
              >
                <span className="block truncate text-md font-bold">{entry.title}</span>
                <span className="muted-label mt-0.5 block">
                  {EXAM_PROVIDER_LABELS[entry.provider]} · {entry.level} ·{' '}
                  {new Date(entry.createdAt).toLocaleDateString('de-DE')}
                </span>
              </button>
              <button
                type="button"
                className="icon-btn h-9 w-9"
                aria-label={`Guide löschen: ${entry.title}`}
                onClick={() => setConfirm({ kind: 'guide', id: entry.id })}
              >
                <Trash size={16} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="saved-packs-heading" className="space-y-2">
        <h3 id="saved-packs-heading" className="text-lg font-bold">
          Gespeicherte Fragensets
        </h3>
        {savedPacks.isLoading && (
          <div className="flex justify-center py-6" role="status">
            <Spinner size={22} />
          </div>
        )}
        {!savedPacks.isLoading && packs.length === 0 && (
          <EmptyState icon={ChatsCircle} title="Noch kein Fragenset">
            Wähle in einem Guide ein Thema und übe die Fragen. Wenn dir ein Set gefällt, speichere es
            hier.
          </EmptyState>
        )}
        <ul className="space-y-2">
          {packs.map((entry) => (
            <li key={entry.id} className="card flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => openPack(entry)}
              >
                <span className="block truncate text-md font-bold">{entry.theme}</span>
                <span className="muted-label mt-0.5 block">
                  {EXAM_PROVIDER_LABELS[entry.provider]} · {entry.level} ·{' '}
                  {entry.pack.questions.length} Fragen
                </span>
              </button>
              <button
                type="button"
                className="icon-btn h-9 w-9"
                aria-label={`Fragenset löschen: ${entry.theme}`}
                onClick={() => setConfirm({ kind: 'pack', id: entry.id })}
              >
                <Trash size={16} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.kind === 'guide' ? 'Guide löschen?' : 'Fragenset löschen?'}
        description="Das gespeicherte Übungsmaterial wird gelöscht. Das kann nicht rückgängig gemacht werden."
        confirmLabel="Löschen"
        busy={deleting}
        onOpenChange={(open) => {
          if (!open) setConfirm(null)
        }}
        onConfirm={() => void remove()}
      />
    </div>
  )
}

export default ExamTab
