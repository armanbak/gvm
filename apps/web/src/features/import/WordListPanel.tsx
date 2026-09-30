import { useState } from 'react'
import { parseWordList, type AiWord } from '@wortschatz/shared'
import { useAppSelector } from '../../app/hooks'
import { TextArea } from '../../components/ui/FormField'
import { messageFor } from '../account/apiError'
import { useGenerateWordsMutation } from '../api/apiSlice'
import { ImportPreview } from './ImportPreview'

/** A plain list of German words, turned into full entries by Gemini. */
export function WordListPanel() {
  const defaultModel = useAppSelector((state) => state.settings.defaultModel)
  const [generate, generateState] = useGenerateWordsMutation()
  const [text, setText] = useState('')
  const [words, setWords] = useState<AiWord[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const parsed = parseWordList(text)

  async function run(): Promise<void> {
    if (parsed.length === 0) return
    setError(null)
    try {
      const answer = await generate({
        task: 'generate',
        model: defaultModel,
        words: parsed,
      }).unwrap()
      if (answer.words.length === 0) {
        setError('Nothing came back for that list. Try fewer words.')
        setWords(null)
        return
      }
      setWords(answer.words)
    } catch (err) {
      setWords(null)
      setError(messageFor(err, 'Something went wrong while talking to Gemini.'))
    }
  }

  function reset(): void {
    setText('')
    setWords(null)
    setError(null)
  }

  // A word added twice in the preview would be saved twice.
  const unique =
    words?.filter(
      (word, index) =>
        words.findIndex(
          (other) =>
            `${other.type}:${other.lemma}`.toLowerCase() ===
            `${word.type}:${word.lemma}`.toLowerCase(),
        ) === index,
    ) ?? null

  return (
    <div className="space-y-3">
      <TextArea
        label="German words"
        value={text}
        rows={6}
        placeholder={'Bahnhof\nübermorgen, sich beeilen'}
        onChange={setText}
      />
      <p className="muted-label">
        {parsed.length === 0
          ? 'One word per line, or separated by commas.'
          : `${parsed.length} ${parsed.length === 1 ? 'word' : 'words'} to look up`}
      </p>
      <button
        type="button"
        className="btn btn-outline w-full"
        disabled={parsed.length === 0 || generateState.isLoading}
        onClick={() => void run()}
      >
        {generateState.isLoading ? 'Thinking…' : 'Fill them in with AI'}
      </button>

      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}

      {unique && <ImportPreview words={unique} onImported={() => setText('')} onReset={reset} />}
    </div>
  )
}
