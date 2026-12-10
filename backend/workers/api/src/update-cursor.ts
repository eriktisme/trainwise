import type { SettledPosition } from '@/domain/contexts/coaching'
import type { StoredPosition } from '@/domain/contexts/training'

const START = 'start'
// The Activities' place, then the Coach turns', which an API before them left out.
const PLACE = /^(?:start|p([1-9]\d{0,14}))(?:c([1-9]\d{0,14}))?$/
// What an API older than the Update's numbering handed out: the storing time and an ID.
const STORED_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Where an Update's next page starts: after these Activity changes and these settled Coach turns. */
export interface UpdatePlace {
  readonly position: StoredPosition | null
  readonly coach: SettledPosition | null
}

const FROM_START: UpdatePlace = { position: null, coach: null }

/** The opaque cursor an Update page carries: where the phone's next page starts. */
export const encodeCursor = ({ position, coach }: UpdatePlace): string =>
  `${position === null ? START : `p${position}`}${coach === null ? '' : `c${coach}`}`

export type DecodedCursor =
  | ({ readonly ok: true } & UpdatePlace)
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
  if (cursor === undefined) return { ok: true, ...FROM_START }
  const place = PLACE.exec(cursor)
  if (place !== null)
    return {
      ok: true,
      position: place[1] === undefined ? null : Number(place[1]),
      coach: place[2] === undefined ? null : Number(place[2]),
    }
  if (isOlderCursor(cursor)) return { ok: true, ...FROM_START }
  return { ok: false }
}
