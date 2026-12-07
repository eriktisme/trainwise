import type { StoredPosition } from '@/domain/contexts/training'

const START = 'start'
const STORED_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The opaque cursor an Update page carries: where the phone's next page starts. */
export const encodeCursor = (position: StoredPosition | null): string =>
  position === null
    ? START
    : btoa(JSON.stringify([position.storedAt, position.id]))
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replaceAll('=', '')

export type DecodedCursor =
  | { readonly ok: true; readonly position: StoredPosition | null }
  | { readonly ok: false }

/** No cursor starts from the beginning; one the API did not make is refused. */
export const decodeCursor = (cursor: string | undefined): DecodedCursor => {
  if (cursor === undefined || cursor === START)
    return { ok: true, position: null }
  try {
    const parsed: unknown = JSON.parse(
      atob(cursor.replaceAll('-', '+').replaceAll('_', '/'))
    )
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'string' &&
      STORED_AT.test(parsed[0]) &&
      typeof parsed[1] === 'string' &&
      UUID.test(parsed[1])
    )
      return { ok: true, position: { storedAt: parsed[0], id: parsed[1] } }
  } catch {
    // Not base64 or not JSON: refused below like any other cursor the API did not make.
  }
  return { ok: false }
}
