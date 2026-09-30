/** Time-ordered identifiers and timestamps used by every table. */

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/** 26-character ULID: 10 chars of millisecond timestamp + 16 chars of randomness. */
export function ulid(now: number = Date.now()): string {
  let time = ''
  let t = now
  for (let i = 0; i < 10; i++) {
    time = CROCKFORD[t % 32]! + time
    t = Math.floor(t / 32)
  }
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  let random = ''
  for (const byte of bytes) random += CROCKFORD[byte % 32]!
  return time + random
}

/** Canonical timestamp format for `created_at` / `updated_at`. */
export function nowIso(): string {
  return new Date().toISOString()
}
