import type { PlannedPhase, PlannedWorkout, Sport } from '@repo/contracts'

import { formatDay, formatTime } from '@/format/format'
import type { IntervalsState } from '@/providers/intervals'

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

// The days TrainWise keeps on the watch, today and the six after it, in the Athlete's time zone as the server's deliveryWindow.
const WINDOW_DAYS = 7

// The watch cannot follow sets, so strength stays in the app.
const ON_WATCH: ReadonlySet<Sport> = new Set(['running', 'cycling'])

/** Where the phone stands with the Athlete's watch: what is done, and whether TrainWise can still send. */
export interface WatchContext {
  readonly today: string
  /** The Workouts an Activity counts as. */
  readonly done: ReadonlySet<string>
  /** False once Intervals.icu is disconnected or stopped accepting TrainWise, when nothing new is sent. */
  readonly connected: boolean
}

/** Whether TrainWise can still send; while unknown, such as with no signal, it is taken as yes rather than alarm the Athlete. */
export const canSend = (status: IntervalsState['status']): boolean =>
  status !== 'lost' && status !== 'not connected'

// The server stops before writing a Delivery without a working Connection, so nothing else is on its way.
const NOT_CONNECTED = 'not connected'

const statusOf = (delivery: DeliveryRow | undefined): WatchStatus => {
  if (delivery === undefined) return 'waiting'
  if (delivery.status === 'sent') return 'on-watch'
  if (delivery.status === 'failed') return 'not-sent'
  return delivery.status === 'sending' ? 'sending' : 'waiting'
}

/** The last day TrainWise keeps on the watch, six days after today. */
export const lastWatchDay = (today: string): string =>
  addDays(today, WINDOW_DAYS - 1)

/** Where one Workout stands with the watch. */
export type WorkoutOnWatch = Pick<WatchRow, 'status' | 'failure' | 'failedAt'>

/**
 * Where one Workout stands with the watch, as the watch screen and the
 * Workout's own screen both show it; undefined for one TrainWise will never
 * send, done before it was sent.
 */
export const watchStatusOf = (
  workout: Pick<PlannedWorkout, 'id' | 'sport'>,
  delivery: DeliveryRow | undefined,
  { done, connected }: Pick<WatchContext, 'done' | 'connected'>
): WorkoutOnWatch | undefined => {
  if (!ON_WATCH.has(workout.sport))
    return { status: 'app-only', failure: null, failedAt: null }
  if (
    delivery === undefined &&
    workout.id !== undefined &&
    done.has(workout.id)
  )
    return undefined
  const unsent = !connected && delivery?.status !== 'sent'
  const status = unsent ? 'not-sent' : statusOf(delivery)
  return {
    status,
    failure: unsent
      ? NOT_CONNECTED
      : status === 'not-sent'
        ? (delivery?.failure ?? null)
        : null,
    failedAt: status === 'not-sent' ? (delivery?.updatedAt ?? null) : null,
  }
}

/** Why a Workout did not reach the watch, in a few words. */
export const notSentReason = (failure: string | null): string => {
  if (failure === NOT_CONNECTED) return 'Intervals.icu is not connected'
  if (failure === 'no calendar access')
    return 'TrainWise may not write to your Intervals.icu calendar'
  return "Intervals.icu didn't answer, and TrainWise tries again on its own"
}

/** Why a strength Workout did not reach Hevy, in a few words. */
export const notInHevyReason = (failure: string | null): string => {
  if (failure === NOT_CONNECTED) return 'Hevy is not connected'
  if (failure === 'routine limit')
    return 'your Hevy account already holds its 4 routines'
  return "Hevy didn't answer, and TrainWise tries again on its own"
}

/**
 * Each Workout of today and the six days after, with where its Delivery
 * stands. One TrainWise will never send is left out: done before it was
 * sent, or a Goal Event no longer in the Athlete's list.
 */
export const watchRows = (
  phases: readonly PlannedPhase[],
  deliveries: readonly DeliveryRow[],
  goalEvents: readonly GoalEventFacts[],
  { today, done, connected }: WatchContext
): readonly WatchRow[] => {
  const last = lastWatchDay(today)
  const byWorkout = new Map(deliveries.map((each) => [each.workoutId, each]))
  const names = new Map(goalEvents.map((event) => [event.id, event.name]))
  const todayDate = dateOf(today)
  return phases
    .flatMap((phase) => phase.weeks.flatMap((week) => week.workouts))
    .filter((workout) => workout.date >= today && workout.date <= last)
    .flatMap((workout): WatchRow[] => {
      if (workout.id === undefined) return []
      if (workout.goalEventId !== null && !names.has(workout.goalEventId))
        return []
      const day = formatDay(dateOf(workout.date), todayDate)
      const title = workoutTitle(
        workout,
        workout.goalEventId === null
          ? undefined
          : names.get(workout.goalEventId)
      )
      const where = watchStatusOf(workout, byWorkout.get(workout.id), {
        done,
        connected,
      })
      if (where === undefined) return []
      return [
        {
          workoutId: workout.id,
          date: workout.date,
          sport: workout.sport,
          title,
          detail:
            where.status === 'app-only' ? `${day} · sets are in the app` : day,
          ...where,
        },
      ]
    })
}

/** What went wrong with the Workouts that did not send, and what happens next, or undefined when nothing did. */
export const watchProblem = (
  rows: readonly WatchRow[],
  connected: boolean
):
  | {
      readonly title: string
      readonly message: string
      readonly reconnect: boolean
    }
  | undefined => {
  const failed = rows.filter((row) => row.status === 'not-sent')
  const first = failed[0]
  // Already on the watch stays there, but nothing changed or new reaches it.
  if (first === undefined && !connected)
    return {
      title: 'Intervals.icu is not connected',
      message:
        'What is on your watch stays there, but no changes reach it. Connect Intervals.icu again and TrainWise keeps it in step.',
      reconnect: true,
    }
  if (first === undefined) return undefined
  const what =
    failed.length === 1
      ? `${first.title} on ${first.detail} didn't send`
      : `${failed.length} workouts didn't send`
  if (failed.some((row) => row.failure === NOT_CONNECTED))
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
