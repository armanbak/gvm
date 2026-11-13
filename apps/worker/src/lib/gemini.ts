import {
  aiCompareSchema,
  aiExamGuideSchema,
  aiExamPackSchema,
  aiExtractResponseSchema,
  aiGrammarResponseSchema,
  aiReadingResponseSchema,
  aiSpeechResponseSchema,
  aiSpeakingPromptSchema,
  aiWritingPromptSchema,
  aiInvalidWordSchema,
  aiResponseSchemaFor,
  aiReviewResponseSchema,
  aiWordSchemaFor,
  DEFAULT_MODEL_ID,
  geminiResponseSchema,
  geminiSchemaFrom,
  isModelId,
  mapGeminiError,
  persianBatchResponseSchema,
  persianOnlyResponseSchema,
  salvageExamGuide,
  salvageExamPack,
  salvageGrammar,
  salvageReview,
  salvageSpeech,
  salvageTranslation,
  stripJsonFences,
  systemPromptFor,
  taskBlock,
  translationResponseSchema,
  type AiErrorInfo,
  type AiCompareResponse,
  type AiExamGuide,
  type AiExamInvalid,
  type AiExamPack,
  type AiExtractResponse,
  type AiGrammarInvalid,
  type AiGrammarResponse,
  type AiReadingResponse,
  type AiSpeechInvalid,
  type AiSpeechResponse,
  type AiSpeakingPrompt,
  type AiWritingPrompt,
  type AiInvalidWord,
  type AiResponse,
  type AiReviewInvalid,
  type AiReviewResponse,
  type AiSlot,
  type AiTask,
  type AiWord,
  type PersianBatchResponse,
  type PersianOnlyResponse,
  type TaskParams,
  type TranslationResponse,
} from '@wortschatz/shared'

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models'
/** Default per-attempt budget; interactive lookups use a shorter one and hedge. */
const TIMEOUT_MS = 45_000
/** Vision + structured review answers are bigger: they get their own budget. */
const REVIEW_TIMEOUT_MS = 60_000
/** A theme guide is the largest answer this app asks for. */
const EXAM_GUIDE_TIMEOUT_MS = 120_000
/** A question pack is smaller but still needs room for a dozen answers. */
const EXAM_QUESTIONS_TIMEOUT_MS = 90_000
/** Audio takes longer to ingest than text; a four-minute talk still needs room. */
const SPEECH_TIMEOUT_MS = 120_000
/** One reader passage: short input, short answer. */
const TRANSLATION_TIMEOUT_MS = 30_000
/** A generated reading passage is short; switch to the fallback model sooner. */
const READING_TIMEOUT_MS = 25_000
/**
 * If the user's model is overloaded or too slow, one retry on this stable model
 * beats leaving the page with "nothing came back". The instant Persian bubble
 * uses it only after its own key ring is exhausted.
 */
const FALLBACK_MODEL_ID = 'gemini-3.5-flash'
/** Instant Persian bubble: tiny JSON answer, so fail fast and let the UI retry. */
const PERSIAN_ONLY_TIMEOUT_MS = 6_000
/** Background batch prefetch: larger answer, but still bounded. */
const PERSIAN_BATCH_TIMEOUT_MS = 20_000
/** Instant Persian bubble: one meaning plus its short explanation, kept tight. */
const PERSIAN_ONLY_MAX_OUTPUT_TOKENS = 400
/** Enough for ten compact items plus their CEFR levels and meaning notes. */
const PERSIAN_BATCH_MAX_OUTPUT_TOKENS = 2_000
/**
 * Interactive lookups race a second key if the first has not answered by now.
 * Normal calls finish well before this, so only the slow tail pays for a hedge.
 */
const INTERACTIVE_HEDGE_MS = 350
/**
 * Last key slot that answered an interactive lookup. Preferring it avoids
 * starting every tap on a key that is temporarily rate-limited or unhealthy.
 */
let lastGoodInteractiveSlot: number | null = null
/** A quota-limited key/model pair rests for a minute or Google's retry delay. */
const KEY_QUOTA_COOLDOWN_MS = 60_000
/** A rejected key stays out of rotation until it is fixed or replaced. */
const KEY_AUTH_COOLDOWN_MS = 10 * 60_000
/** Prefetch may fail over, but never across the whole key ring in one batch. */
const PREFETCH_MAX_ATTEMPTS = 2
/**
 * Isolate-local health memory. Keyed by model + key because a key can be
 * exhausted on the lite model while still serving a larger one. Values are
 * epoch milliseconds; a missing or expired entry means the key is usable.
 */
const keyHealth = new Map<string, number>()
/**
 * The bubble is latency-critical: the lite model answers a one-line JSON
 * payload noticeably faster than a full-entry model, and the prompt still
 * carries every exactness rule. It is the default, not a hard pin: the player
 * settings may choose another offered model.
 */
export const PERSIAN_ONLY_MODEL = 'gemini-3.5-flash-lite'
/** The wire schema caps answers at 20 words; extras are reported, not parsed. */
const MAX_RESPONSE_WORDS = 20

export type GeminiResult =
  | { ok: true; data: AiResponse; invalid: AiInvalidWord[]; slot: AiSlot; model: string }
  | { ok: true; data: AiReviewResponse; invalid: AiReviewInvalid[]; slot: AiSlot; model: string }
  | { ok: true; data: AiGrammarResponse; invalid: AiGrammarInvalid[]; slot: AiSlot; model: string }
  | { ok: true; data: TranslationResponse; invalid: []; slot: AiSlot; model: string }
  | { ok: true; data: AiExamGuide; invalid: AiExamInvalid[]; slot: AiSlot; model: string }
  | { ok: true; data: AiExamPack; invalid: AiExamInvalid[]; slot: AiSlot; model: string }
  | { ok: true; data: PersianOnlyResponse; invalid: []; slot: AiSlot; model: string }
  | { ok: true; data: PersianBatchResponse; invalid: []; slot: AiSlot; model: string }
  | { ok: true; data: AiCompareResponse; invalid: []; slot: AiSlot; model: string }
  | { ok: true; data: AiExtractResponse; invalid: []; slot: AiSlot; model: string }
  | { ok: true; data: AiReadingResponse; invalid: []; slot: AiSlot; model: string }
  | { ok: true; data: AiWritingPrompt; invalid: []; slot: AiSlot; model: string }
  | { ok: true; data: AiSpeakingPrompt; invalid: []; slot: AiSlot; model: string }
  | { ok: true; data: AiSpeechResponse; invalid: AiSpeechInvalid[]; slot: AiSlot; model: string }
  | { ok: false; error: AiErrorInfo; slot?: AiSlot }

export interface GeminiOptions {
  keys?: string
  model?: string
  task: AiTask
  params: TaskParams
  /**
   * Bulk `generate` coordination: the word-batch index within one import run.
   * Mapped onto a key slot (`(keyIndex + keyOffset) % keyCount`) so every
   * batch uses a separate key in fixed round-robin order. Absent = legacy
   * random pick.
   */
  keyIndex?: number
  /** Random per-run start offset from the browser; spreads small runs across keys. */
  keyOffset?: number
  /** Injected in tests so the network is never touched. */
  fetchImpl?: typeof fetch
}

/** Comma/semicolon/whitespace-separated secret → trimmed, unique key list. */
export function splitKeys(secret: string | undefined): string[] {
  const keys = (secret ?? '')
    .split(/[\s,;]+/)
    .map((key) => key.trim().replace(/^['"]+|['"]+$/g, '').trim())
    .filter(Boolean)
  return [...new Set(keys)]
}

/** True while a key/model pair is cooling down after quota or auth rejection. */
function keyIsCooling(model: string, key: string, now = Date.now()): boolean {
  const id = `${model}\u0000${key}`
  const until = keyHealth.get(id)
  if (until === undefined) return false
  if (until > now) return true
  keyHealth.delete(id)
  return false
}

/** Remembers only key-specific failures; model-wide errors would block every key. */
function noteKeyFailure(model: string, key: string, error: AiErrorInfo): void {
  let cooldown = 0
  if (error.kind === 'quota') {
    cooldown = Math.max(KEY_QUOTA_COOLDOWN_MS, (error.retryAfterSeconds ?? 0) * 1_000)
  } else if (isKeyAuthError(error)) {
    cooldown = KEY_AUTH_COOLDOWN_MS
  }
  if (cooldown > 0) keyHealth.set(`${model}\u0000${key}`, Date.now() + cooldown)
}

function noteKeySuccess(model: string, key: string): void {
  keyHealth.delete(`${model}\u0000${key}`)
}

/** Test hook: forget every cooldown and the preferred interactive slot. */
export function clearKeyHealth(): void {
  keyHealth.clear()
  lastGoodInteractiveSlot = null
}

/** A key rejection that another key can recover from; not an input problem. */
function isKeyAuthError(error: AiErrorInfo): boolean {
  return (
    error.kind === 'client' &&
    (error.geminiStatus === 'PERMISSION_DENIED' || error.geminiStatus === 'UNAUTHENTICATED')
  )
}

/** Deterministic slot for bulk batches: `slot % keys.length`, cycling when outnumbered. */
export function pickKeyForSlot(secret: string | undefined, slot: number): string | null {
  const keys = splitKeys(secret)
  if (keys.length === 0) return null
  const index = ((Math.trunc(slot) % keys.length) + keys.length) % keys.length
  return keys[index] ?? null
}

/** Comma-separated secret → one uniformly random key. Never logged or echoed. */
export function pickKey(secret: string | undefined): string | null {
  const keys = splitKeys(secret)
  if (keys.length === 0) return null
  return keys[Math.floor(Math.random() * keys.length)] ?? null
}

/**
 * Quota exhaustion or a key-specific auth rejection: worth trying the next
 * key. Anything else (validation, timeout, network) fails the batch at once.
 * Every attempt is disclosed via `tried` — never a silent retry.
 */
function isFailoverError(error: AiErrorInfo): boolean {
  if (error.kind === 'quota') return true
  return isKeyAuthError(error)
}

/** Sends one task to Gemini and returns either a validated answer or a message. */
export async function runGemini(options: GeminiOptions): Promise<GeminiResult> {
  const requestedModel = resolvedModel(options)
  const result = await runGeminiOnModel(options)
  if (result.ok || !shouldFallBackToStableModel(options, requestedModel, result.error)) {
    return result
  }
  // The chosen model is overloaded, unreachable or too slow. One explicit
  // retry on a stable model is better than showing an empty page; when that
  // also fails, report the original error so the reason stays truthful.
  const fallback = await runGeminiOnModel({ ...options, model: FALLBACK_MODEL_ID })
  return fallback.ok ? fallback : result
}

/** The model a run will actually use: instant Persian defaults to the lite model. */
function resolvedModel(options: GeminiOptions): string {
  const isInstantPersian = options.task === 'persian_only' || options.task === 'persian_batch'
  if (isInstantPersian) return options.model ?? PERSIAN_ONLY_MODEL
  return options.model ?? DEFAULT_MODEL_ID
}

/**
 * A model-wide outage or timeout is worth one retry on another model. Quota,
 * invalid input and malformed answers are not: a different model cannot fix
 * those, and the message must stay specific.
 */
function shouldFallBackToStableModel(
  options: GeminiOptions,
  requestedModel: string,
  error: AiErrorInfo,
): boolean {
  if (requestedModel === FALLBACK_MODEL_ID) return false
  if (!isModelId(FALLBACK_MODEL_ID)) return false
  // The instant bubble already failed over across every key. Quota is often
  // tracked per model, so one retry on the stable model can still answer the
  // tap instead of leaving the word empty.
  if (options.task === 'persian_only' || options.task === 'persian_batch') {
    return (
      error.kind === 'quota' ||
      error.kind === 'server' ||
      error.kind === 'timeout' ||
      error.kind === 'network'
    )
  }
  return error.kind === 'server' || error.kind === 'timeout' || error.kind === 'network'
}

/** Rotation order from `startSlot`: healthy keys first, cooling keys only as a last resort. */
function orderedSlots(keys: string[], model: string, startSlot: number): number[] {
  const count = keys.length
  const rotation: number[] = []
  for (let index = 0; index < count; index += 1) {
    rotation.push((startSlot + index) % count)
  }
  const healthy = rotation.filter((slot) => !keyIsCooling(model, keys[slot]!))
  // If every key is cooling, trying the ring is still better than refusing to
  // call Gemini: a cooldown is a hint, not a guarantee.
  return healthy.length > 0 ? healthy : rotation
}

/** Random start that prefers a key which is not known to be rate-limited. */
function randomStartSlot(keys: string[], model: string): number {
  const healthy: number[] = []
  for (let index = 0; index < keys.length; index += 1) {
    if (!keyIsCooling(model, keys[index]!)) healthy.push(index)
  }
  const pool = healthy.length > 0 ? healthy : keys.map((_, index) => index)
  return pool[Math.floor(Math.random() * pool.length)]!
}

/**
 * A quota message is more actionable when it says whether another key exists.
 * Only claim "all keys" when the request actually tried every configured one.
 */
function exhaustedQuotaError(
  error: AiErrorInfo,
  keyCount: number,
  triedCount: number,
): AiErrorInfo {
  if (error.kind !== 'quota') return error
  if (keyCount === 1) {
    return {
      ...error,
      message: `${error.message} Only one Gemini key is configured on the server, so there is no other key to switch to.`,
    }
  }
  if (triedCount >= keyCount) {
    return {
      ...error,
      message: `${error.message} All ${keyCount} configured Gemini keys hit their limit; add another key or wait for the quota to reset.`,
    }
  }
  return error
}

/** Runs one task against one model; the fallback wrapper above owns retries. */
async function runGeminiOnModel(options: GeminiOptions): Promise<GeminiResult> {
  const keys = splitKeys(options.keys)
  if (keys.length === 0) return { ok: false, error: mapGeminiError({ noKeys: true }) }

  // The instant bubble and background prefetch default to the lite model, but
  // the reader may pick another offered model in the player settings.
  const model = resolvedModel(options)
  if (!isModelId(model)) {
    return { ok: false, error: { kind: 'client', status: 400, message: 'Unknown AI model.' } }
  }

  // Batched bulk generate pins each batch to its own slot (fixed round-robin,
  // cycling via modulo, starting from the run's random offset).
  // Single-word interactive tasks (`persian_only` bubble, `meaning_for_selection`)
  // fail over across all keys too: a quota/auth failure tries the next unused
  // key in order with every attempt disclosed. Everything else keeps the
  // random single-attempt pick.
  const batched =
    typeof options.keyIndex === 'number' &&
    Number.isInteger(options.keyIndex) &&
    options.keyIndex >= 0
  const interactiveFailover =
    options.task === 'persian_only' || options.task === 'meaning_for_selection'
  const prefetchBatch = options.task === 'persian_batch'
  const failover = batched || interactiveFailover || prefetchBatch
  const keyOffset =
    typeof options.keyOffset === 'number' &&
    Number.isInteger(options.keyOffset) &&
    options.keyOffset >= 0
      ? options.keyOffset
      : null
  const offset = keyOffset ?? 0
  // Interactive lookups name their rotating start slot through `keyOffset`:
  // consecutive bubbles spread across keys instead of pinning the last one
  // that answered. Bulk runs already rotate through `keyIndex`.
  const explicitStartSlot = !batched && keyOffset !== null ? keyOffset % keys.length : null
  const preferredSlot =
    !batched &&
    interactiveFailover &&
    explicitStartSlot === null &&
    lastGoodInteractiveSlot !== null &&
    lastGoodInteractiveSlot < keys.length
      ? lastGoodInteractiveSlot
      : null
  const startSlot = batched
    ? ((((options.keyIndex as number) + offset) % keys.length) + keys.length) % keys.length
    : (explicitStartSlot ?? preferredSlot ?? randomStartSlot(keys, model))
  // A cooling key is skipped while any healthy key remains. Prefetch may fail
  // over too, but only to one more key so background warming cannot consume
  // every key before the reader's next tap.
  const slots = orderedSlots(keys, model, startSlot)
  const attempts = prefetchBatch
    ? Math.min(slots.length, PREFETCH_MAX_ATTEMPTS)
    : failover
      ? slots.length
      : 1

  // The instant bubble is latency-critical: race the next key when the first
  // one is slow instead of waiting for a timeout. Batched bulk jobs stay
  // sequential so one run never fans out across all keys at once.
  if (!batched && interactiveFailover && slots.length > 1) {
    return runInteractiveHedged(keys, slots, options, model)
  }

  const tried: number[] = []
  let lastError: AiErrorInfo | null = null
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const slot = slots[attempt]!
    tried.push(slot)
    const key = keys[slot]
    if (!key) break
    const result = await attemptGemini(key, options, model)
    const info: AiSlot = { index: slot, count: keys.length, tried: [...tried] }
    if (result.ok) {
      noteKeySuccess(model, key)
      if (interactiveFailover) lastGoodInteractiveSlot = slot
      return { ...result, slot: info, model }
    }
    noteKeyFailure(model, key, result.error)
    lastError = result.error
    if (
      interactiveFailover &&
      isRetryableInteractiveError(result.error) &&
      lastGoodInteractiveSlot === slot
    ) {
      lastGoodInteractiveSlot = null
    }
    const retryable = prefetchBatch
      ? isRetryableInteractiveError(result.error)
      : isFailoverError(result.error)
    if (!failover || !retryable) {
      return {
        ok: false,
        error: exhaustedQuotaError(result.error, keys.length, tried.length),
        slot: info,
      }
    }
  }
  return {
    ok: false,
    error: exhaustedQuotaError(
      lastError ?? mapGeminiError({ noKeys: true }),
      keys.length,
      tried.length,
    ),
    ...(tried.length > 0
      ? { slot: { index: tried[tried.length - 1]!, count: keys.length, tried } }
      : {}),
  }
}

/**
 * Interactive tasks (the instant bubble and selection explanations) race the
 * next unused key after {@link INTERACTIVE_HEDGE_MS}. A fast error with another
 * key still untried starts that key immediately. The first valid answer wins;
 * every slower attempt is aborted so its tokens and quota are not wasted.
 */
async function runInteractiveHedged(
  keys: string[],
  slots: number[],
  options: GeminiOptions,
  model: string,
): Promise<GeminiResult> {
  const count = keys.length
  const tried: number[] = []
  const controllers = new Map<number, AbortController>()
  let launched = 0
  let inFlight = 0
  let settled = false
  let lastError: AiErrorInfo | null = null
  let lastSlot: number | null = null
  let hedgeTimer: ReturnType<typeof setTimeout> | null = null

  return new Promise<GeminiResult>((resolve) => {
    function finish(result: GeminiResult): void {
      if (settled) return
      settled = true
      if (hedgeTimer) {
        clearTimeout(hedgeTimer)
        hedgeTimer = null
      }
      for (const controller of controllers.values()) {
        if (!controller.signal.aborted) controller.abort()
      }
      resolve(result)
    }

    function failure(error: AiErrorInfo): GeminiResult {
      const index = lastSlot ?? tried[tried.length - 1]!
      return {
        ok: false,
        error: exhaustedQuotaError(error, count, tried.length),
        slot: { index, count, tried: [...tried] },
      }
    }

    function scheduleHedge(): void {
      if (settled || hedgeTimer || launched >= slots.length) return
      hedgeTimer = setTimeout(() => {
        hedgeTimer = null
        launch()
      }, INTERACTIVE_HEDGE_MS)
    }

    function launch(): void {
      if (settled || launched >= slots.length) return
      const slot = slots[launched]!
      launched += 1
      tried.push(slot)
      const controller = new AbortController()
      controllers.set(slot, controller)
      inFlight += 1
      scheduleHedge()
      void attemptGemini(keys[slot]!, options, model, controller.signal).then((result) => {
        inFlight -= 1
        if (settled || (!result.ok && result.aborted === true)) return
        if (result.ok) {
          noteKeySuccess(model, keys[slot]!)
          lastGoodInteractiveSlot = slot
          finish({ ...result, slot: { index: slot, count, tried: [...tried] }, model })
          return
        }
        noteKeyFailure(model, keys[slot]!, result.error)
        lastError = result.error
        lastSlot = slot
        if (isRetryableInteractiveError(result.error) && lastGoodInteractiveSlot === slot) {
          lastGoodInteractiveSlot = null
        }
        if (isRetryableInteractiveError(result.error) && launched < slots.length) {
          launch()
          return
        }
        if (inFlight === 0) {
          finish(failure(lastError ?? mapGeminiError({ noKeys: true })))
        }
      })
    }

    launch()
  })
}

/**
 * A slow or unavailable key is worth another try for interactive lookups.
 * Validation and malformed answers are not: a different key will answer the
 * same way, so only failures that may be key- or moment-specific retry.
 */
function isRetryableInteractiveError(error: AiErrorInfo): boolean {
  if (
    error.kind === 'quota' ||
    error.kind === 'server' ||
    error.kind === 'timeout' ||
    error.kind === 'network'
  ) {
    return true
  }
  return isKeyAuthError(error)
}

/** One key, one attempt: a hung call must free the isolate, not stall it. */
async function attemptGemini(
  key: string,
  options: GeminiOptions,
  model: string,
  externalSignal?: AbortSignal,
): Promise<
  | { ok: true; data: AiResponse; invalid: AiInvalidWord[] }
  | { ok: true; data: AiReviewResponse; invalid: AiReviewInvalid[] }
  | { ok: true; data: AiGrammarResponse; invalid: AiGrammarInvalid[] }
  | { ok: true; data: TranslationResponse; invalid: [] }
  | { ok: true; data: AiExamGuide; invalid: AiExamInvalid[] }
  | { ok: true; data: AiExamPack; invalid: AiExamInvalid[] }
  | { ok: true; data: PersianOnlyResponse; invalid: [] }
  | { ok: true; data: PersianBatchResponse; invalid: [] }
  | { ok: true; data: AiCompareResponse; invalid: [] }
  | { ok: true; data: AiExtractResponse; invalid: [] }
  | { ok: true; data: AiReadingResponse; invalid: [] }
  | { ok: true; data: AiWritingPrompt; invalid: [] }
  | { ok: true; data: AiSpeakingPrompt; invalid: [] }
  | { ok: true; data: AiSpeechResponse; invalid: AiSpeechInvalid[] }
  | { ok: false; error: AiErrorInfo; aborted?: boolean }
> {
  const isReview = options.task === 'review_text'
  const isGrammar = options.task === 'explain_grammar'
  const isTranslation = options.task === 'translate_text'
  const isCompare = options.task === 'compare_words'
  const isExtract = options.task === 'extract_words'
  const isReading = options.task === 'reading_text'
  const isWritingPrompt = options.task === 'writing_prompt'
  const isSpeakingPrompt = options.task === 'speaking_prompt'
  const isSpeech = options.task === 'speak_review'
  const isExamGuide = options.task === 'exam_guide'
  const isExamQuestions = options.task === 'exam_questions'
  const isExam = isExamGuide || isExamQuestions
  const isPersianOnly = options.task === 'persian_only'
  const isPersianBatch = options.task === 'persian_batch'
  const isInstantPersian = isPersianOnly || isPersianBatch
  const isStructured =
    isReview ||
    isGrammar ||
    isTranslation ||
    isCompare ||
    isExtract ||
    isReading ||
    isWritingPrompt ||
    isSpeakingPrompt ||
    isSpeech ||
    isExam
  // Word tasks run cool and think a little: exact Persian choices need
  // determinism plus room for nuance. Review and grammar keep the model
  // defaults so examiner/tutor behaviour never shifts under a setting.
  // The instant bubble and prefetch always run fast: deterministic, low
  // thinking and a bounded output budget regardless of the library settings.
  const isWordTask = !isStructured
  const temperature = isInstantPersian
    ? 0
    : typeof options.params.temperature === 'number' && Number.isFinite(options.params.temperature)
      ? Math.min(1, Math.max(0, options.params.temperature))
      : 0.2
  const thinkingLevel = isInstantPersian ? 'low' : (options.params.thinkingLevel ?? 'medium')
  const controller = new AbortController()
  const abort = (): void => controller.abort()
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort()
    else externalSignal.addEventListener('abort', abort, { once: true })
  }
  const timer = setTimeout(
    () => controller.abort(),
    isExamGuide
      ? EXAM_GUIDE_TIMEOUT_MS
      : isExamQuestions
        ? EXAM_QUESTIONS_TIMEOUT_MS
        : isTranslation
          ? TRANSLATION_TIMEOUT_MS
          : isReading
            ? READING_TIMEOUT_MS
            : isSpeakingPrompt
              ? READING_TIMEOUT_MS
              : isSpeech
                ? SPEECH_TIMEOUT_MS
                : isStructured
                  ? REVIEW_TIMEOUT_MS
                  : isPersianOnly
                    ? PERSIAN_ONLY_TIMEOUT_MS
                    : isPersianBatch
                      ? PERSIAN_BATCH_TIMEOUT_MS
                      : TIMEOUT_MS,
  )
  const fetchImpl = options.fetchImpl ?? fetch
  const release = (): void => {
    clearTimeout(timer)
    externalSignal?.removeEventListener('abort', abort)
  }

  let response: Response
  try {
    response = await fetchImpl(`${ENDPOINT}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            { text: systemPromptFor(options.task, options.params.promptVersion ?? 'detailed') },
          ],
        },
        contents: buildContents(options.task, options.params),
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: isReview
            ? geminiSchemaFrom(aiReviewResponseSchema)
            : isGrammar
              ? geminiSchemaFrom(aiGrammarResponseSchema)
              : isTranslation
                ? geminiSchemaFrom(translationResponseSchema)
                : isCompare
                  ? geminiSchemaFrom(aiCompareSchema)
                  : isExtract
                    ? geminiSchemaFrom(aiExtractResponseSchema)
                    : isReading
                      ? geminiSchemaFrom(aiReadingResponseSchema)
                      : isSpeakingPrompt
                        ? geminiSchemaFrom(aiSpeakingPromptSchema)
                        : isSpeech
                          ? geminiSchemaFrom(aiSpeechResponseSchema)
                          : isWritingPrompt
                            ? geminiSchemaFrom(aiWritingPromptSchema)
                            : isExamGuide
                              ? geminiSchemaFrom(aiExamGuideSchema)
                              : isExamQuestions
                                ? geminiSchemaFrom(aiExamPackSchema)
                                : isPersianOnly
                                  ? geminiSchemaFrom(persianOnlyResponseSchema)
                                  : isPersianBatch
                                    ? geminiSchemaFrom(persianBatchResponseSchema)
                                    : geminiResponseSchema(),
          ...(isWordTask ? { temperature, thinkingConfig: { thinkingLevel } } : {}),
          // Reading practice and generated prompts are short original texts,
          // not reasoning tasks. Low thinking keeps the answer well inside the
          // page's patience.
          ...(isReading || isSpeakingPrompt ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
          ...(isPersianOnly
            ? { maxOutputTokens: PERSIAN_ONLY_MAX_OUTPUT_TOKENS }
            : isPersianBatch
              ? { maxOutputTokens: PERSIAN_BATCH_MAX_OUTPUT_TOKENS }
              : {}),
        },
      }),
      signal: controller.signal,
    })
  } catch (error) {
    release()
    // A hedge loser is aborted by the race, not by the clock: report it as
    // aborted so the caller ignores it instead of surfacing a timeout.
    if (externalSignal?.aborted) {
      return { ok: false, error: mapGeminiError({ timedOut: true }), aborted: true }
    }
    const timedOut =
      controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')
    return {
      ok: false,
      error: mapGeminiError(timedOut ? { timedOut: true } : { networkError: true }),
    }
  }
  release()

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '')
    return { ok: false, error: mapGeminiError({ status: response.status, bodyText }) }
  }

  const body = (await response.json().catch(() => null)) as GeminiEnvelope | null
  const text = body ? extractText(body) : null
  if (text === null) return { ok: false, error: mapGeminiError({ malformed: true }) }

  // Models wrap answers in fences/prose despite Rule 1 — same tolerance as the
  // manual-paste path. Truncation (no closing brace) gets its own message so
  // the retry hint (fewer words per request) is actionable.
  const unfenced = stripJsonFences(text)
  const json = safeJson(unfenced)
  if (json === null) {
    if (!/[}\]]\s*$/.test(unfenced.trim())) {
      return {
        ok: false,
        error: {
          ...mapGeminiError({ malformed: true }),
          message: isReview
            ? 'The AI answer was cut off. Try a shorter text or a smaller photo.'
            : isGrammar
              ? 'The AI answer was cut off. Try again with a shorter topic.'
              : isExam
                ? 'The AI answer was cut off. Try again or ask for fewer themes/questions.'
                : isTranslation
                  ? 'The AI answer was cut off. Select a shorter passage.'
                  : isCompare
                    ? 'The AI answer was cut off. Compare fewer words.'
                    : isExtract
                      ? 'The AI answer was cut off. Try a smaller or sharper photo.'
                      : isReading
                        ? 'The AI answer was cut off. Try again or ask for a shorter text.'
                        : isWritingPrompt
                          ? 'The AI answer was cut off. Try again.'
                          : isSpeakingPrompt
                            ? 'The AI answer was cut off. Try again.'
                            : isSpeech
                              ? 'The examiner answer was cut off. Try a shorter recording.'
                              : 'The AI answer was cut off. Retry with fewer words per request.',
        },
      }
    }
    return { ok: false, error: mapGeminiError({ malformed: true }) }
  }

  if (isReview) {
    // A review stands or falls on its grade and corrected text; single
    // findings are salvaged one by one instead of failing the whole review.
    const salvaged = salvageReview(json)
    if (salvaged) return { ok: true, data: salvaged.review, invalid: salvaged.invalid }
    return { ok: false, error: mapGeminiError({ malformed: true }) }
  }

  if (isGrammar) {
    // A grammar answer stands on its title and simple explanation; single
    // examples and quiz questions are salvaged one by one instead of
    // failing the whole explanation.
    const salvaged = salvageGrammar(json)
    if (salvaged) return { ok: true, data: salvaged.grammar, invalid: salvaged.invalid }
    return { ok: false, error: mapGeminiError({ malformed: true }) }
  }

  if (isTranslation) {
    // A translation only has to be Persian prose; a missing note is fine.
    const salvaged = salvageTranslation(json)
    if (salvaged) return { ok: true, data: salvaged, invalid: [] }
    return { ok: false, error: mapGeminiError({ malformed: true }) }
  }

  if (isCompare) {
    const parsed = aiCompareSchema.safeParse(json)
    if (parsed.success) return { ok: true, data: parsed.data, invalid: [] }
    return { ok: false, error: mapGeminiError({ malformed: true }) }
  }

  if (isExtract) {
    const parsed = aiExtractResponseSchema.safeParse(json)
    if (parsed.success) return { ok: true, data: parsed.data, invalid: [] }
    return { ok: false, error: mapGeminiError({ malformed: true }) }
  }

  if (isReading) {
    const parsed = aiReadingResponseSchema.safeParse(json)
    if (parsed.success) return { ok: true, data: parsed.data, invalid: [] }
    return { ok: false, error: mapGeminiError({ malformed: true }) }
  }

  if (isWritingPrompt) {
    const parsed = aiWritingPromptSchema.safeParse(json)
    if (parsed.success) return { ok: true, data: parsed.data, invalid: [] }
    return { ok: false, error: mapGeminiError({ malformed: true }) }
  }

  if (isSpeakingPrompt) {
    const parsed = aiSpeakingPromptSchema.safeParse(json)
    if (parsed.success) return { ok: true, data: parsed.data, invalid: [] }
    return { ok: false, error: mapGeminiError({ malformed: true }) }
  }

  if (isSpeech) {
    // The transcript and grade must be intact; single findings are salvaged so
    // one malformed quote does not throw away the examiner's whole answer.
    const salvaged = salvageSpeech(json)
    if (salvaged) return { ok: true, data: salvaged.speech, invalid: salvaged.invalid }
    return { ok: false, error: mapGeminiError({ malformed: true }) }
  }

  if (isExamGuide) {
    // One weak theme must not throw away the other nine: keep every valid one
    // and report exactly which positions failed.
    const salvaged = salvageExamGuide(json)
    if (salvaged) return { ok: true, data: salvaged.guide, invalid: salvaged.invalid }
    return { ok: false, error: mapGeminiError({ malformed: true }) }
  }

  if (isExamQuestions) {
    const salvaged = salvageExamPack(json)
    if (salvaged) return { ok: true, data: salvaged.pack, invalid: salvaged.invalid }
    return { ok: false, error: mapGeminiError({ malformed: true }) }
  }

  if (isPersianOnly) {
    const parsed = persianOnlyResponseSchema.safeParse(json)
    if (parsed.success) return { ok: true, data: parsed.data, invalid: [] }
    return { ok: false, error: mapGeminiError({ malformed: true }) }
  }

  if (isPersianBatch) {
    const parsed = persianBatchResponseSchema.safeParse(json)
    if (parsed.success) return { ok: true, data: parsed.data, invalid: [] }
    return { ok: false, error: mapGeminiError({ malformed: true }) }
  }

  const parsed = aiResponseSchemaFor(options.params.flexibleFields !== false).safeParse(json)
  if (parsed.success) return { ok: true, data: parsed.data, invalid: [] }

  // One broken entry must not poison its nine siblings: keep every word that
  // validates and report exactly which positions failed and why.
  const salvaged = salvageWords(json, options.params.flexibleFields !== false)
  if (salvaged && salvaged.words.length > 0) {
    return { ok: true, data: { words: salvaged.words }, invalid: salvaged.invalid }
  }
  return { ok: false, error: mapGeminiError({ malformed: true }) }
}

/**
 * One user turn: the instruction text first, then the photo (if any) as
 * inline data. The model is told in the task block which source to read, so
 * the parts never need to explain themselves.
 */
function buildContents(
  task: AiTask,
  params: TaskParams,
): { role: string; parts: Record<string, unknown>[] }[] {
  const image = task === 'review_text' || task === 'extract_words' ? params.image : undefined
  const audio = task === 'speak_review' ? params.audio : undefined
  const text = taskBlock(task, {
    ...params,
    hasImage: params.hasImage ?? image !== undefined,
    hasAudio: params.hasAudio ?? audio !== undefined,
  })
  const parts: Record<string, unknown>[] = [{ text }]
  if (image) {
    parts.push({ inlineData: { mimeType: image.mimeType, data: image.data } })
  }
  if (audio) {
    parts.push({ inlineData: { mimeType: audio.mimeType, data: audio.data } })
  }
  return [{ role: 'user', parts }]
}

/**
 * Validates each model entry on its own. Returns null when the payload is not
 * a word list at all; otherwise the valid words plus one report per rejected
 * position (capped at the wire maximum).
 */
function salvageWords(
  raw: unknown,
  flexible: boolean,
): { words: AiWord[]; invalid: AiInvalidWord[] } | null {
  if (typeof raw !== 'object' || raw === null) return null
  const list = (raw as { words?: unknown }).words
  if (!Array.isArray(list)) return null
  const words: AiWord[] = []
  const invalid: AiInvalidWord[] = []
  const schema = aiWordSchemaFor(flexible)
  list.slice(0, MAX_RESPONSE_WORDS).forEach((entry, index) => {
    const parsed = schema.safeParse(entry)
    if (parsed.success) {
      words.push(parsed.data)
      return
    }
    const record = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<
      string,
      unknown
    >
    const lemma =
      typeof record['lemma'] === 'string' ? (record['lemma'] as string).slice(0, 120) : null
    const message = parsed.error.issues[0]?.message.slice(0, 300) ?? 'This entry failed validation.'
    const report = aiInvalidWordSchema.safeParse({ index, lemma, message })
    invalid.push(
      report.success ? report.data : { index, lemma, message: 'This entry failed validation.' },
    )
  })
  for (let index = MAX_RESPONSE_WORDS; index < list.length; index += 1) {
    invalid.push({ index, lemma: null, message: 'The answer held more than 20 words.' })
  }
  return { words, invalid }
}

interface GeminiEnvelope {
  candidates?: { content?: { parts?: { text?: string }[] } }[]
}

function extractText(body: GeminiEnvelope): string | null {
  const parts = body.candidates?.[0]?.content?.parts ?? []
  const text = parts.map((part) => part.text ?? '').join('')
  return text.trim().length > 0 ? text : null
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}
