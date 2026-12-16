import type { PlannedPhase, PlannedWorkout } from '@repo/contracts'

import { formatDay, formatDayOfYear, formatDays } from '@/format/format'

import { dateOf, daysBetween } from './days'
import { phaseNames } from './season'

interface Plan {
  readonly phases: readonly PlannedPhase[]
}

const MOST = 5

const spanOf = (phase: PlannedPhase, today: Date) =>
  formatDays(dateOf(phase.startsOn), dateOf(phase.endsOn), today)

/** What makes two Workouts the same, so a Draft's day reads as changed only when what is done that day changes. */
export const workoutKey = (workout: PlannedWorkout) =>
  [
    workout.sport,
    workout.kind,
    workout.template,
    workout.minutes,
    workout.trainingLoad,
    workout.zone,
    workout.intervals?.repeats,
    workout.intervals?.minutes,
    workout.goalEventId,
  ].join('|')

const daysOfWorkouts = (plan: Plan, today: string) => {
  const days = new Map<string, string[]>()
  for (const phase of plan.phases)
    for (const week of phase.weeks)
      for (const workout of week.workouts) {
        if (workout.date < today) continue
        days.set(workout.date, [
          ...(days.get(workout.date) ?? []),
          workoutKey(workout),
        ])
      }
  return days
}

/** The hours of a typical Week from today on, to the half hour, or undefined with none left. */
export const averageHours = (plan: Plan, today: string): number | undefined => {
  const weeks = plan.phases
    .flatMap((phase) => phase.weeks)
    .filter((week) => week.startsOn >= today)
  if (weeks.length === 0) return undefined
  const minutes = weeks.reduce((sum, week) => sum + week.minutes, 0)
  return Math.round(minutes / weeks.length / 30) / 2
}

export interface Named {
  readonly name: string
  readonly phase: PlannedPhase
}

export const named = (phases: readonly PlannedPhase[]): Named[] =>
  phaseNames(phases).flatMap((name, index) => {
    const phase = phases[index]
    return phase === undefined ? [] : [{ name, phase }]
  })

const overlapDays = (a: PlannedPhase, b: PlannedPhase): number => {
  const start = a.startsOn > b.startsOn ? a.startsOn : b.startsOn
  const end = a.endsOn < b.endsOn ? a.endsOn : b.endsOn
  return start > end ? 0 : daysBetween(start, end) + 1
}

/**
 * Pairs each Phase of the Draft with the one it replaces: the same kind on
 * the same days first, then the same kind it overlaps most. A Phase has no ID
 * and its name ("Build 2") moves when one is added in front, so neither will do.
 */
export const pairPhases = (
  before: readonly Named[],
  after: readonly Named[]
): Map<Named, Named> => {
  const pairs = new Map<Named, Named>()
  const free = new Set(before)
  const take = (each: Named, was: Named | undefined) => {
    if (was === undefined) return
    pairs.set(each, was)
    free.delete(was)
  }
  for (const each of after)
    take(
      each,
      [...free].find(
        ({ phase }) =>
          phase.kind === each.phase.kind &&
          phase.startsOn === each.phase.startsOn &&
          phase.endsOn === each.phase.endsOn
      )
    )
  for (const each of after) {
    if (pairs.has(each)) continue
    let best: Named | undefined
    let most = 0
    for (const was of free) {
      const days =
        was.phase.kind === each.phase.kind
          ? overlapDays(was.phase, each.phase)
          : 0
      if (days > most) {
        best = was
        most = days
      }
    }
    take(each, best)
  }
  return pairs
}

/** The days from today on whose Workouts the Draft changes, in order. */
export const changedDays = (
  current: Plan,
  draft: Plan,
  today: string
): string[] => {
  const oldDays = daysOfWorkouts(current, today)
  const newDays = daysOfWorkouts(draft, today)
  const changed = [...new Set([...oldDays.keys(), ...newDays.keys()])].filter(
    (day) => (oldDays.get(day) ?? []).join() !== (newDays.get(day) ?? []).join()
  )
  changed.sort()
  return changed
}

const hoursText = (hours: number) =>
  `${Number.isInteger(hours) ? hours : hours.toFixed(1)} h`

/**
 * What a Draft changes from the current Season Plan, in a few lines the
 * Athlete reads before approving it: Phases added, dropped or moved, the
 * hours of a typical Week ahead, and the days whose Workouts change.
 */
export const whatChanged = (
  current: Plan,
  draft: Plan,
  today: string
): string[] => {
  const now = dateOf(today)
  const lines: string[] = []
  const before = named(current.phases)
  const after = named(draft.phases)
  const pairs = pairPhases(before, after)
  for (const each of after) {
    const was = pairs.get(each)
    if (was === undefined)
      lines.push(`Adds ${each.name}, ${spanOf(each.phase, now)}.`)
    else if (
      was.phase.startsOn !== each.phase.startsOn ||
      was.phase.endsOn !== each.phase.endsOn
    )
      lines.push(
        `${each.name} is now ${spanOf(each.phase, now)}, was ${spanOf(was.phase, now)}.`
      )
  }
  const kept = new Set(pairs.values())
  for (const each of before)
    if (!kept.has(each)) lines.push(`Drops ${each.name}.`)

  const hoursBefore = averageHours(current, today)
  const hoursAfter = averageHours(draft, today)
  if (
    hoursBefore !== undefined &&
    hoursAfter !== undefined &&
    hoursBefore !== hoursAfter
  )
    lines.push(
      // Rounded to the half hour, so 0 may still hold a few short Workouts.
      hoursAfter === 0
        ? `Little or no training in the weeks ahead, was ${hoursText(hoursBefore)} a week.`
        : `About ${hoursText(hoursAfter)} a week ahead, was ${hoursText(hoursBefore)}.`
    )

  const changed = changedDays(current, draft, today)
  const [first] = changed
  if (first !== undefined)
    lines.push(
      changed.length === 1
        ? `The workouts on ${formatDay(dateOf(first), now)} change.`
        : `Workouts change on ${changed.length} days, from ${formatDayOfYear(dateOf(first), now)}.`
    )

  if (lines.length === 0)
    return ['The same phases and workouts, made from your latest changes.']
  return lines.length > MOST
    ? [
        ...lines.slice(0, MOST - 1),
        `And ${lines.length - MOST + 1} more changes.`,
      ]
    : lines
}
