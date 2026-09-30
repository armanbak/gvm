/**
 * Worker environment bindings and Hono context types. `GEMINI_API_KEYS` is a
 * secret and must never be echoed back to the browser or written to logs.
 */
export type WorkerEnv = {
  DB: D1Database
  ASSETS: Fetcher
  GEMINI_API_KEYS?: string
  APP_ENV?: string
}

export type AppEnv = {
  Bindings: WorkerEnv
  Variables: {
    /** Present only when a valid session cookie was presented. */
    userId?: string
  }
}
