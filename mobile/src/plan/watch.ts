import type { PlannedPhase, Sport } from '@repo/contracts'

import { formatDay, formatTime } from '@/format/format'

import { addDays, dateOf } from './days'
import type { GoalEventFacts } from './season'
import { workoutTitle } from './workout'

/** Where a Workout of the coming week stands on its way to the watch. */
export type WatchStatus =
  | 'on-watch'
  | 'sending'
  | 'not-sent'
  | 'waiting'
  | 'app-only'

/** A Delivery as the phone keeps it. */
export interface DeliveryRow {
  readonly workoutId: string
  readonly status: string
  readonly failure: string | null
  readonly updatedAt: Date
}

export interface WatchRow {
  readonly workoutId: string
  readonly date: string
  readonly sport: Sport
  readonly title: string
  /** "Thu 10 Dec", and why a Workout stays in the app. */
  readonly detail: string
  readonly status: WatchStatus
  readonly failure: string | null
  readonly failedAt: Date | null
}

// The days TrainWise keeps on the watch: seven, from the first not yet begun anywhere, as the server's deliveryWindow.
const WINDOW_DAYS = 7
const AHEAD_MS = 14 * 60 * 60 * 1000

const firstSentDay = (at: Date): string =>
  new Date(at.getTime() + AHEAD_MS).toISOString().slice(0, 10)

// The watch cannot follow sets, so strength stays in the app.
const ON_WATCH: ReadonlySet<Sport> = new Set(['running', 'cycling'])

const statusOf = (delivery: DeliveryRow | undefined): WatchStatus => {
  if (delivery === undefined) return 'waiting'
  if (delivery.status === 'sent') return 'on-watch'
  if (delivery.status === 'failed') return 'not-sent'
  return delivery.status === 'sending' ? 'sending' : 'waiting'
}

/**
 * Each Workout from today to the last day TrainWise keeps on the watch, with
 * where its Delivery stands, as of the last Update; a day already begun
 * somewhere then is left out unless it was sent, as TrainWise no longer sends it.
 */
export const watchRows = (
  phases: readonly PlannedPhase[],
  deliveries: readonly DeliveryRow[],
  goalEvents: readonly GoalEventFacts[],
  today: string,
  updatedAt: Date | null
): readonly WatchRow[] => {
  const first = updatedAt === null ? today : firstSentDay(updatedAt)
  const last = addDays(first, WINDOW_DAYS - 1)
  const byWorkout = new Map(deliveries.map((each) => [each.workoutId, each]))
  const names = new Map(goalEvents.map((event) => [event.id, event.name]))
  const todayDate = dateOf(today)
  return phases
    .flatMap((phase) => phase.weeks.flatMap((week) => week.workouts))
    .filter((workout) => workout.date >= today && workout.date <= last)
    .flatMap((workout): WatchRow[] => {
      if (workout.id === undefined) return []
      const day = formatDay(dateOf(workout.date), todayDate)
      const title = workoutTitle(
        workout,
        workout.goalEventId === null
          ? undefined
          : names.get(workout.goalEventId)
      )
      if (!ON_WATCH.has(workout.sport))
        return [
          {
            workoutId: workout.id,
            date: workout.date,
            sport: workout.sport,
            title,
            detail: `${day} · sets are in the app`,
            status: 'app-only',
            failure: null,
            failedAt: null,
          },
        ]
      const delivery = byWorkout.get(workout.id)
      if (delivery === undefined && workout.date < first) return []
      const status = statusOf(delivery)
      return [
        {
          workoutId: workout.id,
          date: workout.date,
          sport: workout.sport,
          title,
          detail: day,
          status,
          failure: status === 'not-sent' ? (delivery?.failure ?? null) : null,
          failedAt:
            status === 'not-sent' ? (delivery?.updatedAt ?? null) : null,
        },
      ]
    })
}

/** What went wrong with the Workouts that did not send, and what happens next, or undefined when nothing did. */
export const watchProblem = (
  rows: readonly WatchRow[]
):
  | {
      readonly title: string
      readonly message: string
      readonly reconnect: boolean
    }
  | undefined => {
  const failed = rows.filter((row) => row.status === 'not-sent')
  const first = failed[0]
  if (first === undefined) return undefined
  const what =
    failed.length === 1
      ? `${first.title} on ${first.detail} didn't send`
      : `${failed.length} workouts didn't send`
  if (failed.some((row) => row.failure === 'not connected'))
    return {
      title: what,
      message:
        'Intervals.icu is not connected, so nothing reaches your watch. Connect it again and TrainWise sends them.',
      reconnect: true,
    }
  if (failed.some((row) => row.failure === 'no calendar access'))
    return {
      title: what,
      message:
        'TrainWise may not write to your Intervals.icu calendar. Connect Intervals.icu again and allow it, and TrainWise sends them.',
      reconnect: true,
    }
  const at = first.failedAt === null ? '' : ` at ${formatTime(first.failedAt)}`
  return {
    title: what,
    message: `Intervals.icu didn't answer${at}. TrainWise tries again on its own, and again each night.`,
    reconnect: false,
  }
}

/** "4 on your watch · 1 not sent", the line that leads to the watch screen. */
export const watchSummary = (rows: readonly WatchRow[]): string => {
  const count = (status: WatchStatus) =>
    rows.filter((row) => row.status === status).length
  const parts = [
    count('on-watch') > 0 ? `${count('on-watch')} on your watch` : undefined,
    count('sending') + count('waiting') > 0
      ? `${count('sending') + count('waiting')} on the way`
      : undefined,
    count('not-sent') > 0 ? `${count('not-sent')} not sent` : undefined,
  ].filter((part) => part !== undefined)
  return parts.length === 0 ? 'Nothing to send this week' : parts.join(' · ')
}
