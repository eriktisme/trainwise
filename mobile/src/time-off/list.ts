import type { Interruption } from '@repo/contracts'
import { asc, eq } from 'drizzle-orm'

import type { Database } from '@/db/database'
import { interruptions } from '@/db/schema'
import { formatDayOfYear, formatDays } from '@/format/format'

import { dateOf, LIMIT_NAMES, SPORT_NAMES, TYPE_NAMES } from './rules'

export const TIME_OFF_TABLES = [interruptions]

export const readTimeOff = (db: Database): Interruption[] =>
  db
    .select()
    .from(interruptions)
    .orderBy(asc(interruptions.startsOn), asc(interruptions.id))
    .all()

// One read per ID, so a screen's live query keeps the same one from render to render.
const reads = new Map<string, (db: Database) => Interruption | undefined>()

export const readOneTimeOff = (id: string) => {
  const known = reads.get(id)
  if (known !== undefined) return known
  const read = (db: Database) =>
    db.select().from(interruptions).where(eq(interruptions.id, id)).get()
  reads.set(id, read)
  return read
}

/** Time off still running or to come, and what is over, each in the order it starts. */
export const splitByToday = (
  all: readonly Interruption[],
  today: string
): { current: Interruption[]; past: Interruption[] } => ({
  current: all.filter(({ endsOn }) => endsOn === null || endsOn >= today),
  past: all.filter(({ endsOn }) => endsOn !== null && endsOn < today),
})

/** A row in the list: "Injury · No running", "Gear · Running", "From 3 March, until you're cleared". */
export const describeTimeOff = (
  {
    type,
    startsOn,
    endsOn,
    restriction,
    easeBack,
    stillPossible,
  }: Interruption,
  today: Date
): { title: string; detail: string } => ({
  title:
    restriction !== null
      ? `${TYPE_NAMES[type]} · ${LIMIT_NAMES[restriction]}`
      : stillPossible !== undefined && stillPossible.length > 0
        ? `${TYPE_NAMES[type]} · ${stillPossible.map((sport) => SPORT_NAMES[sport]).join(' and ')}`
        : easeBack === true
          ? `${TYPE_NAMES[type]} · Easing back in`
          : TYPE_NAMES[type],
  detail:
    endsOn === null
      ? `From ${formatDayOfYear(dateOf(startsOn), today)}, until you're cleared`
      : endsOn === startsOn
        ? formatDayOfYear(dateOf(startsOn), today)
        : formatDays(dateOf(startsOn), dateOf(endsOn), today),
})
