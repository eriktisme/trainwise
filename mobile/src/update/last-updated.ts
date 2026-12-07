import type * as schema from '@/db/schema'

type UpdateState = Pick<
  typeof schema.updateState.$inferSelect,
  'updatedAt' | 'failure'
>

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

const pad = (n: number) => String(n).padStart(2, '0')

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate()

/*
 * A clock time rather than "5 min ago", so the line stays true on a screen
 * left open without anything re-rendering it.
 */
const when = (at: Date, now: Date): string => {
  const time = `${pad(at.getHours())}:${pad(at.getMinutes())}`
  if (sameDay(at, now)) return `at ${time}`
  const yesterday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1
  )
  if (sameDay(at, yesterday)) return `yesterday at ${time}`
  const day = `${at.getDate()} ${MONTHS[at.getMonth()]}`
  return at.getFullYear() === now.getFullYear()
    ? `${day} at ${time}`
    : `${day} ${at.getFullYear()}`
}

/** The line a screen shows about how current its data is, such as "Offline · updated at 09:30". */
export const describeLastUpdated = (
  state: UpdateState | undefined,
  now: Date
): string => {
  const updatedAt = state?.updatedAt ?? null
  const failure = state?.failure ?? null
  const problem =
    failure === null
      ? undefined
      : failure === 'offline'
        ? 'Offline'
        : 'Could not update'
  if (updatedAt === null) return problem ?? 'Not updated yet'
  const updated = `updated ${when(updatedAt, now)}`
  return problem === undefined
    ? updated.charAt(0).toUpperCase() + updated.slice(1)
    : `${problem} · ${updated}`
}
