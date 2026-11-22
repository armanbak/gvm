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
const PERSIAN_ONLY_TIMEOUT_MS = 4_000
/** A tap must answer or hand off to the stable fallback within this budget. */
const PERSIAN_ONLY_TOTAL_TIMEOUT_MS = 4_000
/** The stable fallback still has to feel instant; do not restart a long clock. */
const PERSIAN_ONLY_FALLBACK_TIMEOUT_MS = 2_500
/** Background batch prefetch: larger answer, but still bounded. */
const PERSIAN_BATCH_TIMEOUT_MS = 20_000
/** Instant Persian bubble: one meaning plus its short explanation, kept tight. */
const PERSIAN_ONLY_MAX_OUTPUT_TOKENS = 400
/** Enough for ten compact items plus their CEFR levels and meaning notes. */
const PERSIAN_BATCH_MAX_OUTPUT_TOKENS = 2_000
/**
 * Interactive lookups race exactly one extra key if the first has not answered
 * by now. Normal calls finish well before this, so only a genuinely stalled key
 * pays for a hedge; the delay must stay well above a typical lite answer or
 * every tap would spend quota on two keys.
 */
const INTERACTIVE_HEDGE_MS = 1_500
/** One interactive lookup may have the first key and one hedge in flight at once. */
const MAX_INTERACTIVE_IN_FLIGHT = 2
/**
 * One tap tries at most this many healthy keys. Walking the whole ring on every
 * tap turns one quota response into a burst against every project, and the next
 * tap repeats it because all those keys now look cooling. The remaining keys
 * stay in rotation for the next tap, so none becomes unreachable.
 */
const INTERACTIVE_MAX_ATTEMPTS = 3
/** When every key is cooling, one probe is enough; the next tap probes another. */
const INTERACTIVE_COOLING_PROBES = 1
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
 * Last key that successfully answered, per model. Interactive lookups start
 * here instead of rotating onto an exhausted project; only a cooldown sends
 * them back to the rotation. Bulk runs update this too, so a key that just
 * served Add with AI is the first one the next bubble tries. Isolate-local,
 * like `keyHealth`.
 */
const lastGoodKeyByModel = new Map<string, string>()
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
  /**
   * Internal attempt cap. The stable-model fallback raises it to the full key
   * count: Add with AI proves that a working key may sit anywhere in the ring,
   * and a single probe can miss it. All cooling keys still collapse to one
   * probe, so this cannot turn a later tap into a whole-ring burst.
   */
  maxAttempts?: number
  /** Internal per-attempt timeout; the instant fallback uses a shorter one. */
  timeoutMs?: number
  /** Injected in tests so the network is never touched. */
  fetchImpl?: typeof fetch
}

/** Comma/semicolon/whitespace-separated secret → trimmed, unique key list. */
export function splitKeys(secret: string | undefined): string[] {
  const keys = (secret ?? '')
    .split(/[\s,;]+/)
    .map((key) =>
      key
        .trim()
        .replace(/^['"]+|['"]+$/g, '')
        .trim(),
    )
    .filter(Boolean)
  return [...new Set(keys)]
}

/** Milliseconds left on a key/model cooldown; 0 when the key is usable. */
function keyCooldownRemaining(model: string, key: string, now = Date.now()): number {
  const id = `${model}\u0000${key}`
  const until = keyHealth.get(id)
  if (until === undefined) return 0
  const remaining = until - now
  if (remaining > 0) return remaining
  keyHealth.delete(id)
  return 0
}

/** True while a key/model pair is cooling down after quota or auth rejection. */
function keyIsCooling(model: string, key: string, now = Date.now()): boolean {
  return keyCooldownRemaining(model, key, now) > 0
}

/**
 * Remembers key-specific failures. A quota or auth rejection cools that
 * key/model pair; every other key stays available, so one rejected project
 * never makes the whole model look dead. There is deliberately no model-wide
 * circuit: if several keys fail, an instant tap still walks the rest of the
 * ring before it declares the ring exhausted or hands off to the fallback.
 */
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
  lastGoodKeyByModel.set(model, key)
}

/** Last successful slot for interactive work, or null when it is unknown/cooling. */
function lastGoodInteractiveSlot(keys: string[], model: string): number | null {
  const key = lastGoodKeyByModel.get(model)
  if (!key) return null
  const slot = keys.indexOf(key)
  if (slot < 0) {
    lastGoodKeyByModel.delete(model)
    return null
  }
  return keyIsCooling(model, key) ? null : slot
}

/** Test hook: forget every key cooldown and preferred slot. */
export function clearKeyHealth(): void {
  keyHealth.clear()
  lastGoodKeyByModel.clear()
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
  // The chosen model is overloaded, unreachable or too slow. Retry on the
  // stable model; when that also fails, report the original error so the reason
  // stays truthful. The stable ring may be walked once because Add with AI
  // proves a working key can sit anywhere in it and a single probe often misses
  // it. Start from the browser's remembered slot when the bubble names one,
  // since it survives an isolate restart; otherwise move past the slot the
  // failed tap used. The worker's own affinity for the stable model still wins
  // when it exists, covering a key that just served Add with AI. Keep the same
  // hedged, two-in-flight cap so the walk cannot fan out all at once.
  const triedSlots = result.slot?.tried
  const lastTried = triedSlots?.[triedSlots.length - 1]
  const fallbackOffset =
    options.task === 'persian_only' && options.keyOffset !== undefined
      ? options.keyOffset
      : lastTried !== undefined
        ? lastTried + 1
        : options.keyOffset
  const fallback = await runGeminiOnModel({
    ...options,
    model: FALLBACK_MODEL_ID,
    // Only the bubble walks the whole fallback ring: the other tasks either
    // already walked their own ring (bulk) or have no next tap to recover on.
    // `runGeminiOnModel` still collapses an all-cooling ring to one probe.
    maxAttempts:
      options.task === 'persian_only' ? Math.max(1, splitKeys(options.keys).length) : 1,
    keyOffset: fallbackOffset,
    // The lite attempt may already have spent the whole tap budget. Give the
    // stable model a short, separate clock instead of restarting the full one.
    ...(options.task === 'persian_only' ? { timeoutMs: PERSIAN_ONLY_FALLBACK_TIMEOUT_MS } : {}),
  })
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
  // The instant bubble already failed over across the configured keys. Quota
  // is often tracked per model, so a retry on the stable model can still answer
  // the tap instead of leaving the word empty.
  if (options.task === 'persian_only') {
    return (
      error.kind === 'quota' ||
      error.kind === 'server' ||
      error.kind === 'timeout' ||
      error.kind === 'network'
    )
  }
  // Background prefetch is speculative: never spend the stable model's quota
  // on it, or warming one subtitle can starve the reader's next tap.
  if (options.task === 'persian_batch') return false
  return error.kind === 'server' || error.kind === 'timeout' || error.kind === 'network'
}

interface SlotPlan {
  /** Key slots to try in order: healthy first, then cooling keys when asked. */
  slots: number[]
  /** Every configured key was still cooling when this request started. */
  allCooling: boolean
  /** Seconds until the soonest cooling key may work again; 0 when none is. */
  retryAfterSeconds: number
}

/**
 * Rotation order from `startSlot`, healthy keys only while any exist. A cooling
 * key is not retried in the same tap: that is what turned one quota response
 * into a burst across the whole ring. When every key is cooling the rotation is
 * still returned so the caller can probe one and report the cooldown, and the
 * next tap can probe the next key.
 */
function planSlots(keys: string[], model: string, startSlot: number): SlotPlan {
  const count = keys.length
  const rotation: number[] = []
  for (let index = 0; index < count; index += 1) {
    rotation.push((startSlot + index) % count)
  }
  const healthy: number[] = []
  let soonest = Number.POSITIVE_INFINITY
  for (const slot of rotation) {
    const remaining = keyCooldownRemaining(model, keys[slot]!)
    if (remaining <= 0) healthy.push(slot)
    else if (remaining < soonest) soonest = remaining
  }
  if (healthy.length > 0) {
    return { slots: healthy, allCooling: false, retryAfterSeconds: 0 }
  }
  return {
    slots: rotation,
    allCooling: true,
    retryAfterSeconds: Math.max(1, Math.ceil(soonest / 1_000)),
  }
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
 * Only claim "all keys" when the request actually tried every configured one,
 * or when every key was already known cooling. Keys in one Google Cloud
 * project share its quota, so "add another key" alone can be misleading.
 */
function exhaustedQuotaError(
  error: AiErrorInfo,
  keyCount: number,
  triedCount: number,
  allCooling = false,
  waitSeconds = 0,
): AiErrorInfo {
  if (error.kind !== 'quota') return error
  const retryAfter = Math.max(error.retryAfterSeconds ?? 0, waitSeconds)
  const base = retryAfter > 0 ? { ...error, retryAfterSeconds: retryAfter } : error
  if (keyCount === 1) {
    return {
      ...base,
      message: `${base.message} Only one Gemini key is configured on the server, so there is no other key to switch to.`,
    }
  }
  if (triedCount >= keyCount) {
    return {
      ...base,
      message: `${base.message} All ${keyCount} configured Gemini keys hit their limit. Keys created in the same Google Cloud project share one quota; add a key from another project or wait for the quota to reset.`,
    }
  }
  if (allCooling) {
    return {
      ...base,
      message: `${base.message} Every configured Gemini key is cooling down after usage-limit responses; the first may recover in about ${retryAfter} seconds.`,
    }
  }
  return base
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
  // A cold interactive lookup names its start slot through `keyOffset`, so a
  // fresh isolate spreads first taps across the ring. Once a key has answered,
  // sticky affinity wins: start there (it also covers a key that just served Add
  // with AI) instead of rotating onto an exhausted project. If that key cools,
  // the rotation finds the next healthy one. Bulk runs already rotate through
  // `keyIndex`; callers without an offset start on a random healthy key.
  const explicitStartSlot = !batched && keyOffset !== null ? keyOffset % keys.length : null
  const preferredSlot =
    !batched && interactiveFailover ? lastGoodInteractiveSlot(keys, model) : null
  const startSlot = batched
    ? ((((options.keyIndex as number) + offset) % keys.length) + keys.length) % keys.length
    : (preferredSlot ?? explicitStartSlot ?? randomStartSlot(keys, model))
  // A cooling key is skipped while any healthy key remains. An interactive tap
  // is capped at a few healthy keys so one bad round cannot burst the whole
  // ring; a tap that starts with every key cooling probes just one, and the
  // next tap moves on. All keys stay reachable across taps. Bulk work keeps its
  // full rotation because it has no next tap to recover on, and prefetch is
  // capped separately so background warming cannot drain the reader's keys.
  const plan = planSlots(keys, model, startSlot)
  const requestedAttempts =
    typeof options.maxAttempts === 'number' &&
    Number.isInteger(options.maxAttempts) &&
    options.maxAttempts > 0
      ? options.maxAttempts
      : Number.POSITIVE_INFINITY
  const taskAttempts = prefetchBatch
    ? PREFETCH_MAX_ATTEMPTS
    : interactiveFailover && !batched
      ? plan.allCooling
        ? INTERACTIVE_COOLING_PROBES
        : // An explicit cap (the stable fallback) may exceed the normal tap cap.
          requestedAttempts === Number.POSITIVE_INFINITY
          ? INTERACTIVE_MAX_ATTEMPTS
          : requestedAttempts
      : Number.POSITIVE_INFINITY
  const attempts = Math.min(plan.slots.length, failover ? taskAttempts : 1)

  // The instant bubble is latency-critical: race one extra key when the first
  // one is slow instead of waiting for a timeout. Fast quota/auth errors move
  // straight to the next unused key; the race keeps at most two attempts in
  // flight while the tap walks the whole ring. Batched bulk jobs stay
  // sequential so one run never fans out across all keys at once.
  if (!batched && interactiveFailover && plan.slots.length > 1 && attempts > 1) {
    return runInteractiveHedged(keys, plan, options, model, attempts)
  }

  const tried: number[] = []
  let lastError: AiErrorInfo | null = null
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const slot = plan.slots[attempt]!
    tried.push(slot)
    const key = keys[slot]
    if (!key) break
    const result = await attemptGemini(key, options, model)
    const info: AiSlot = { index: slot, count: keys.length, tried: [...tried] }
    if (result.ok) {
      noteKeySuccess(model, key)
      return { ...result, slot: info, model }
    }
    noteKeyFailure(model, key, result.error)
    lastError = result.error
    const retryable = prefetchBatch
      ? isRetryableInteractiveError(result.error)
      : isFailoverError(result.error)
    if (!failover || !retryable) {
      return {
        ok: false,
        error: exhaustedQuotaError(
          result.error,
          keys.length,
          tried.length,
          plan.allCooling,
          plan.retryAfterSeconds,
        ),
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
      plan.allCooling,
      plan.retryAfterSeconds,
    ),
    ...(tried.length > 0
      ? { slot: { index: tried[tried.length - 1]!, count: keys.length, tried } }
      : {}),
  }
}

/**
 * Interactive tasks (the instant bubble and selection explanations) start one
 * key and race exactly one extra key after {@link INTERACTIVE_HEDGE_MS}. At
 * most two attempts are ever in flight, and a fast retryable error refills the
 * freed slot with the next planned key up to the tap cap. That gives a stalled
 * key a chance to be bypassed without turning every tap into a burst across the
 * whole ring. The first valid answer wins; slower attempts are aborted so their
 * tokens are not wasted.
 */
async function runInteractiveHedged(
  keys: string[],
  plan: SlotPlan,
  options: GeminiOptions,
  model: string,
  attemptLimit: number,
): Promise<GeminiResult> {
  const count = keys.length
  const slots = plan.slots
  const limit = Math.min(attemptLimit, slots.length)
  const tried: number[] = []
  const controllers = new Map<number, AbortController>()
  let launched = 0
  let inFlight = 0
  let settled = false
  let lastError: AiErrorInfo | null = null
  let lastSlot: number | null = null
  let hedgeTimer: ReturnType<typeof setTimeout> | null = null
  let deadlineTimer: ReturnType<typeof setTimeout> | null = null

  return new Promise<GeminiResult>((resolve) => {
    function finish(result: GeminiResult): void {
      if (settled) return
      settled = true
      cancelHedge()
      if (deadlineTimer) {
        clearTimeout(deadlineTimer)
        deadlineTimer = null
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
        error: exhaustedQuotaError(
          error,
          count,
          tried.length,
          plan.allCooling,
          plan.retryAfterSeconds,
        ),
        slot: { index, count, tried: [...tried] },
      }
    }

    function cancelHedge(): void {
      if (!hedgeTimer) return
      clearTimeout(hedgeTimer)
      hedgeTimer = null
    }

    function scheduleHedge(): void {
      if (
        settled ||
        hedgeTimer ||
        launched >= limit ||
        inFlight === 0 ||
        inFlight >= MAX_INTERACTIVE_IN_FLIGHT
      ) {
        return
      }
      hedgeTimer = setTimeout(() => {
        hedgeTimer = null
        if (settled || launched >= limit || inFlight === 0) return
        launch()
      }, INTERACTIVE_HEDGE_MS)
    }

    function launch(): void {
      if (settled || launched >= limit || inFlight >= MAX_INTERACTIVE_IN_FLIGHT) return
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
          finish({ ...result, slot: { index: slot, count, tried: [...tried] }, model })
          return
        }
        noteKeyFailure(model, keys[slot]!, result.error)
        lastError = result.error
        lastSlot = slot
        // A fast quota/auth failure frees a slot: fill it with the next key
        // immediately, even while the hedge is still running. Waiting for the
        // hedge first lets one stalled key hide the rest of the ring until the
        // tap budget expires, which looks like a false "all keys exhausted".
        if (
          isRetryableInteractiveError(result.error) &&
          launched < limit &&
          inFlight < MAX_INTERACTIVE_IN_FLIGHT
        ) {
          launch()
          return
        }
        // The failure is not retryable, or the ring is spent: if a hedge is
        // still running, let it answer before declaring the tap exhausted.
        if (inFlight > 0) return
        finish(failure(lastError ?? mapGeminiError({ noKeys: true })))
      })
    }

    // A tap must not sit through a second full attempt timeout just because
    // the hedge is also slow. Hand off to the stable fallback on budget.
    if (options.task === 'persian_only') {
      deadlineTimer = setTimeout(() => {
        deadlineTimer = null
        finish(failure(mapGeminiError({ timedOut: true })))
      }, PERSIAN_ONLY_TOTAL_TIMEOUT_MS)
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
  const defaultTimeoutMs = isExamGuide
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
                    : TIMEOUT_MS
  const timer = setTimeout(
    () => controller.abort(),
    options.timeoutMs && options.timeoutMs > 0 ? options.timeoutMs : defaultTimeoutMs,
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
            {
              text: systemPromptFor(
                options.task,
                options.params.promptVersion ?? 'detailed',
                options.params.formHints === true,
              ),
            },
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
