import type * as schema from '@/db/schema'
import { formatDate, formatDay, formatTime } from '@/format/format'

type UpdateState = Pick<
  typeof schema.updateState.$inferSelect,
  'updatedAt' | 'failure'
>

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate()

/*
 * A clock time rather than "5 min ago", so the line stays true on a screen
 * left open without anything re-rendering it.
 */
const when = (at: Date, now: Date): string => {
  const time = formatTime(at)
  if (sameDay(at, now)) return `at ${time}`
  const yesterday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1
  )
  if (sameDay(at, yesterday)) return `yesterday at ${time}`
  return at.getFullYear() === now.getFullYear()
    ? `${formatDay(at)} at ${time}`
    : formatDate(at)
}

/** What stopped the last Update, in words, or undefined when nothing did. */
export const problemOf = (
  state: Pick<UpdateState, 'failure'> | undefined
): string | undefined => {
  const failure = state?.failure ?? null
  // Slowing down is not a failure to show: the next Update simply comes later.
  if (failure === null || failure === 'rate limited') return undefined
  return failure === 'offline' ? 'Offline' : 'Could not update'
}

/** What the quiet line under the bar says, and whether it is a problem. */
export interface StatusLine {
  readonly line: string
  readonly problem: boolean
}

/**
 * The line under the bar, only when it has something to say: offline or an
 * Update that failed, changes still saving, or nothing new since an earlier
 * day. Data from today with nothing waiting needs no line, as the mark in
 * the bar already shows an Update while it runs.
 */
export const statusLineOf = (
  state: UpdateState | undefined,
  now: Date,
  saving = 0
): StatusLine | undefined => {
  const problem = problemOf(state) !== undefined
  const updatedAt = state?.updatedAt ?? null
  if (
    !problem &&
    saving === 0 &&
    (updatedAt === null || sameDay(updatedAt, now))
  )
    return undefined
  return { line: describeLastUpdated(state, now, saving), problem }
}

/**
 * The line a screen shows about how current its data is, such as "Offline ·
 * updated at 09:30", or "Saving 1 change…" while `saving` changes wait to
 * send and nothing says they cannot.
 */
export const describeLastUpdated = (
  state: UpdateState | undefined,
  now: Date,
  saving = 0
): string => {
  const updatedAt = state?.updatedAt ?? null
  const problem = problemOf(state)
  if (problem === undefined && saving > 0)
    return saving === 1 ? 'Saving 1 change…' : `Saving ${saving} changes…`
  if (updatedAt === null) return problem ?? 'Not updated yet'
  const updated = `updated ${when(updatedAt, now)}`
  return problem === undefined
    ? updated.charAt(0).toUpperCase() + updated.slice(1)
    : `${problem} · ${updated}`
}
