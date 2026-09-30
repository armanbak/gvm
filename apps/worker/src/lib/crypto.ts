/**
 * Opaque session tokens. The raw token only ever exists in the HttpOnly cookie;
 * the database stores its SHA-256, so a leaked database cannot be replayed.
 */

const encoder = new TextEncoder()

/** URL-safe random token (32 bytes -> 43 characters). */
export function randomToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** SHA-256 of a token, hex encoded. */
export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
