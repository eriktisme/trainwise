import { NO_ANSWER_TITLES } from '@/api/no-answer'
import { gotNoAnswer } from '@/api/status'
import type * as schema from '@/db/schema'
import { formatDate, formatDay, formatTime } from '@/format/format'
import type { Stage } from '@/ui/wait-stage'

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
  return gotNoAnswer(failure) ? NO_ANSWER_TITLES[failure] : 'Could not update'
}

/** What the quiet line under the bar says, and whether it is a problem. */
export interface StatusLine {
  readonly line: string
  readonly problem: boolean
}

/** Changes waiting to send, and how that wait shows, as `useWaitStage` says. */
export interface Saving {
  readonly count: number
  readonly stage: Stage
}

const NOT_SAVING: Saving = { count: 0, stage: 'hidden' }

/**
 * The line under the bar, only when something is wrong or on its way:
 * no answer from TrainWise or an Update that failed, or changes still saving once that wait
 * shows, so a change sent at once never pushes the screen down and back.
 * When it last updated is said only after a pull to refresh, so the line
 * never shows a time by itself.
 */
export const statusLineOf = (
  state: UpdateState | undefined,
  { count, stage }: Saving = NOT_SAVING
): StatusLine | undefined => {
  const problem = problemOf(state)
  if (problem !== undefined) return { line: problem, problem: true }
  if (stage === 'hidden') return undefined
  // A shown wait stays a moment after the last change has gone, still saying one is saving.
  const saving = Math.max(count, 1)
  return {
    line: saving === 1 ? 'Saving 1 change…' : `Saving ${saving} changes…`,
    problem: false,
  }
}

/**
 * The line a screen shows about how current its data is, such as "No connection
 * · updated at 09:30", or "Saving 1 change…" while `saving` changes wait to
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
