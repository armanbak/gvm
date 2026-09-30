import { z } from 'zod'
import { badRequest } from './http'

/** Parses already-read JSON text with a shared schema, mapping issues onto a 400. */
export function parseJsonText<T>(text: string, schema: z.ZodType<T>): T {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw badRequest('The request body must be valid JSON.')
  }
  const result = schema.safeParse(raw)
  if (!result.success) {
    throw badRequest(
      'Some fields are invalid.',
      result.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.') || '(root)',
        message: issue.message,
      })),
    )
  }
  return result.data
}

/** Parses a JSON body with a shared Zod schema, mapping issues onto a 400. */
export async function readJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  let text: string
  try {
    text = await request.text()
  } catch {
    throw badRequest('The request body must be valid JSON.')
  }
  return parseJsonText(text, schema)
}

/** Parses a single query-string parameter. */
export function readQuery<T>(
  value: string | null | undefined,
  schema: z.ZodType<T>,
  name: string,
): T {
  const result = schema.safeParse(value ?? '')
  if (!result.success) {
    throw badRequest(`Invalid query parameter "${name}".`)
  }
  return result.data
}

/**
 * Parses the whole query string with a shared schema. Keys the schema does not
 * declare are dropped, so an unknown `?foo=bar` never fails the request.
 */
export function readQueryObject<T>(params: URLSearchParams, schema: z.ZodType<T>): T {
  const raw: Record<string, string> = {}
  for (const [key, value] of params) raw[key] = value
  const result = schema.safeParse(raw)
  if (!result.success) {
    throw badRequest(
      'Some filters are invalid.',
      result.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.') || '(root)',
        message: issue.message,
      })),
    )
  }
  return result.data
}
