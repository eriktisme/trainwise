import type { StoredPosition } from '@/domain/contexts/training'

const START = 'start'
const PLACE = /^p([1-9]\d{0,14})$/
// What an API older than the Update's numbering handed out: the storing time and an ID.
const STORED_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The opaque cursor an Update page carries: where the phone's next page starts. */
export const encodeCursor = (position: StoredPosition | null): string =>
  position === null ? START : `p${position}`

export type DecodedCursor =
  | { readonly ok: true; readonly position: StoredPosition | null }
  | { readonly ok: false }

const isOlderCursor = (cursor: string): boolean => {
  try {
    const parsed: unknown = JSON.parse(
      atob(cursor.replaceAll('-', '+').replaceAll('_', '/'))
    )
    return (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'string' &&
      STORED_AT.test(parsed[0]) &&
      typeof parsed[1] === 'string' &&
      UUID.test(parsed[1])
    )
  } catch {
    return false
  }
}

/**
 * No cursor starts from the beginning, and so does one an older API made,
 * since sending a phone everything again loses nothing; any other the API
 * did not make is refused.
 */
export const decodeCursor = (cursor: string | undefined): DecodedCursor => {
  if (cursor === undefined || cursor === START)
    return { ok: true, position: null }
  const place = PLACE.exec(cursor)?.[1]
  if (place !== undefined) return { ok: true, position: Number(place) }
  if (isOlderCursor(cursor)) return { ok: true, position: null }
  return { ok: false }
}
