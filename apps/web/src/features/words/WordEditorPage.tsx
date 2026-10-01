import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { WordEditorForm } from './WordEditorForm'

/** Route wrapper: the same form the desktop drawer uses, with page chrome. */
export default function WordEditorPage() {
  const { wordId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const from = (location.state as { from?: string } | null)?.from ?? '/library'
  const isNew = !wordId || wordId === 'new'

  return (
    <WordEditorForm
      wordId={isNew ? null : (wordId ?? null)}
      from={from}
      onLeave={(replace) => navigate(from, { replace })}
    />
  )
}
