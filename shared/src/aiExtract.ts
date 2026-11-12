import { z } from 'zod'
import { detectSeparableVerb } from './video'

/**
 * Word extraction from a photo of a marked-up German text. The learner says
 * which marks matter (all, highlighter, circle, underline) and, for a
 * highlighter, which colour; the model returns the German words, phrases or
 * whole highlighted sentences under those marks in reading order.
 */

export const EXTRACT_MARKINGS = ['all', 'highlight', 'circle', 'underline'] as const
export type ExtractMarking = (typeof EXTRACT_MARKINGS)[number]

export const EXTRACT_MARKING_LABELS: Record<ExtractMarking, string> = {
  all: 'Any mark',
  highlight: 'Highlighter',
  circle: 'Circled',
  underline: 'Underlined',
}

export const EXTRACT_COLORS = ['yellow', 'green', 'blue', 'pink', 'purple', 'orange'] as const
export type ExtractColor = (typeof EXTRACT_COLORS)[number]

export const aiExtractItemSchema = z.object({
  /** German word or phrase exactly as it appears under the mark. */
  word: z.string().trim().min(1).max(120),
  /** Optional German context, e.g. the sentence around a verb + preposition. */
  context: z.string().trim().max(300).nullable().default(null),
})
export type AiExtractItem = z.infer<typeof aiExtractItemSchema>

export const aiExtractResponseSchema = z.object({
  words: z.array(aiExtractItemSchema).max(100),
})
export type AiExtractResponse = z.infer<typeof aiExtractResponseSchema>

/**
 * A highlighted finite verb often hides a separable prefix at the end of its
 * clause ("gebe" in "Ich gebe nicht auf"). The prompt asks the model to return
 * the full infinitive, but this client-side pass guarantees the same result
 * when the model ignores that instruction. Multi-word phrases are left alone:
 * they already carry their own preposition and object.
 */
export function normalizeExtractedWord(item: AiExtractItem): AiExtractItem {
  const word = item.word.trim()
  const context = item.context?.trim() ?? ''
  if (!word || !context || /\s/u.test(word)) return item
  const detected = detectSeparableVerb(word, context)
  if (!detected?.split) return item
  if (detected.infinitive.toLowerCase() === word.toLowerCase()) return item
  return { ...item, word: detected.infinitive }
}

export const EXTRACT_SYSTEM_PROMPT = `You read a photo of a German text that a learner marked while studying. Extract the marked words, phrases or sentences as vocabulary entries.

OUTPUT
Return exactly one JSON object and nothing else:
{"words": [{"word": string, "context": string|null}]}
The last character must be "}". No markdown, no prose, no extra fields.

MARKING RULE
Only extract text that carries the requested mark. If the request says "Any mark", include every highlighted, circled or underlined word or phrase. If a colour is named, take only marks of that colour. Never return unmarked words, headings, page numbers or the learner's own notes in another language.

ENTRY RULE
1. Return what is actually under the mark, in reading order, without duplicates. An entry may be a single word, a multi-word phrase, a clause or a whole sentence.
2. Phrase rule: for a verb with a preposition and its object, return the whole marked chunk, for example "sich für etwas interessieren" or "warten auf den Bus". Never split a marked phrase into single words.
3. Sentence rule: if one mark covers a whole clause or sentence, return that entire clause or sentence verbatim as one entry. Keep its word order and punctuation, including commas; never reduce it to the single most important word and never break it into several entries. Use the same sentence in "context". When two separate marks sit inside one sentence, return each marked part as its own entry.
4. For a noun, include the article that appears in the text when one is written there; otherwise return the noun alone.
5. Separable verbs (trennbare Verben): if the mark covers a finite stem whose prefix is stranded at the end of the same clause, return the full separable infinitive and put the sentence in "context". For example, mark "gebe" in "Ich gebe nicht auf" → return "aufgeben", and mark "fange" in "Ich fange morgen an" → return "anfangen". Set the marker on the prefix too ("auf" in "Ich gebe nicht auf") to the same infinitive. A prefix that governs a noun or pronoun is a preposition, not a particle: "Ich stehe auf dem Berg" stays "stehen", "Ich gehe mit dir" stays "gehen", and existential "es gibt" stays "geben".
6. Verbs with fixed prepositions and reflexive verbs: return the citation form with the reflexive pronoun and the governing preposition, so the entry keeps its meaning. For example, return "sich freuen über" (be happy about) or "sich freuen auf" (look forward to), never bare "freuen". The same verb with different prepositions is a different vocabulary entry, so never merge "sich freuen über" with "sich freuen auf"; the sentence in "context" shows which one the text uses.
7. Put the surrounding German sentence in "context" whenever it is needed to understand a verb, a preposition, a reflexive form or a separable form; otherwise null. The sentence is what lets the learner tell "sich über etwas freuen" from "sich auf etwas freuen".
8. Keep each entry at most 120 characters. If a marked sentence is longer, return the marked clause that carries the meaning rather than dropping the mark.
9. If no mark matches, return {"words": []}. Never invent text that is not visible in the photo.`

export function extractTaskBlock(marking: ExtractMarking, color: string | null): string {
  const mark =
    marking === 'all'
      ? 'any marked text (highlighted, circled or underlined)'
      : marking === 'highlight'
        ? `text highlighted${color ? ` in ${color}` : ''}`
        : marking === 'circle'
          ? 'circled text'
          : 'underlined text'
  return `TASK: Read the attached photo and return every German word, phrase or whole sentence that is ${mark}. Keep reading order and remove duplicates. If a mark covers a whole sentence, return the entire sentence as one entry. The photo is the only source; do not add text that is not marked.`
}
