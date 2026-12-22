import { EXPORT_TOKEN_DAYS } from '@repo/contracts'

/*
 * An Export Token, as `GLOSSARY.md` names it, reads
 * `tw_export.<User, base64url>.<secret, base64url>`. It names its User so
 * the API can look its fingerprint up as that User alone, under the same
 * row-level security as a session, rather than search every Athlete's.
 * Naming another User only looks among that User's fingerprints, where a
 * secret it did not make is never found.
 */
const PREFIX = 'tw_export'

/** 256 bits, so a secret is never guessed. */
export const SECRET_BYTES = 32

const DAY_MS = 24 * 60 * 60 * 1000

const PARTS = /^tw_export\.([A-Za-z0-9_-]{1,200})\.([A-Za-z0-9_-]{43})$/

const base64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')

const fromBase64url = (text: string): string | undefined => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(
      Uint8Array.from(
        atob(text.replaceAll('-', '+').replaceAll('_', '/')),
        (char) => char.charCodeAt(0)
      )
    )
  } catch {
    return undefined
  }
}

/** The token for the User with a secret of `SECRET_BYTES` random bytes. */
export const exportTokenFor = (userId: string, secret: Uint8Array): string =>
  `${PREFIX}.${base64url(new TextEncoder().encode(userId))}.${base64url(secret)}`

/** Whether a request's bearer is an Export Token rather than a session, judged by its shape alone. */
export const isExportToken = (bearer: string): boolean =>
  bearer.startsWith(`${PREFIX}.`)

/** The User a token names, or undefined for one not made by `exportTokenFor`. */
export const userOfExportToken = (token: string): string | undefined => {
  const parts = PARTS.exec(token)
  const userId = parts?.[1] === undefined ? undefined : fromBase64url(parts[1])
  return userId === '' ? undefined : userId
}

/** The fingerprint kept in place of the token: SHA-256, in hex. */
export const fingerprintOf = async (token: string): Promise<string> =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
    ),
    (byte) => byte.toString(16).padStart(2, '0')
  ).join('')

/** When a token made or renewed at `now` runs out. */
export const expiryFrom = (now: Date): Date =>
  new Date(now.getTime() + EXPORT_TOKEN_DAYS * DAY_MS)
