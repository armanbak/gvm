/**
 * Small HTTP error type so routes can `throw` a well-formed client error and the
 * global error handler turns it into a JSON envelope. Details never reach logs.
 */
export interface AiFailureDetails {
  httpStatus?: number
  geminiStatus?: string
  detail?: string
  retryAfterSeconds?: number
  /** Which key slot(s) served the batch — slot numbers only, never key material. */
  slot?: { index: number; count: number; tried: number[] }
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly issues?: { path: string; message: string }[],
    readonly details?: AiFailureDetails,
  ) {
    super(message)
    this.name = 'HttpError'
  }
}

export const badRequest = (message: string, issues?: { path: string; message: string }[]) =>
  new HttpError(400, 'bad_request', message, issues)

export const unauthorized = (message = 'Sign in to continue.') =>
  new HttpError(401, 'unauthorized', message)

export const forbidden = (message = 'You cannot access that resource.') =>
  new HttpError(403, 'forbidden', message)

export const notFound = (message = 'Not found.') => new HttpError(404, 'not_found', message)

export const conflict = (message: string) => new HttpError(409, 'conflict', message)
