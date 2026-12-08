import type { PlannedPhase, PlannedWorkout } from '@repo/contracts'

import { formatDay, formatDayOfYear, formatDays } from '@/format/format'

import { dateOf } from './days'
import { phaseNames } from './season'

interface Plan {
  readonly phases: readonly PlannedPhase[]
}

const MOST = 5

const spanOf = (phase: PlannedPhase, today: Date) =>
  formatDays(dateOf(phase.startsOn), dateOf(phase.endsOn), today)

const workoutKey = (workout: PlannedWorkout) =>
  [
    workout.sport,
    workout.kind,
    workout.template,
    workout.minutes,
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

const averageHours = (plan: Plan, today: string): number | undefined => {
  const weeks = plan.phases
    .flatMap((phase) => phase.weeks)
    .filter((week) => week.startsOn >= today)
  if (weeks.length === 0) return undefined
  const minutes = weeks.reduce((sum, week) => sum + week.minutes, 0)
  return Math.round(minutes / weeks.length / 30) / 2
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
  const before = phaseNames(current.phases).map((name, index) => ({
    name,
    phase: current.phases[index],
  }))
  const after = phaseNames(draft.phases).map((name, index) => ({
    name,
    phase: draft.phases[index],
  }))
  for (const { name, phase } of after) {
    if (phase === undefined) continue
    const was = before.find((each) => each.name === name)?.phase
    if (was === undefined) lines.push(`Adds ${name}, ${spanOf(phase, now)}.`)
    else if (was.startsOn !== phase.startsOn || was.endsOn !== phase.endsOn)
      lines.push(
        `${name} is now ${spanOf(phase, now)}, was ${spanOf(was, now)}.`
      )
  }
  for (const { name } of before)
    if (!after.some((each) => each.name === name)) lines.push(`Drops ${name}.`)

  const hoursBefore = averageHours(current, today)
  const hoursAfter = averageHours(draft, today)
  if (
    hoursBefore !== undefined &&
    hoursAfter !== undefined &&
    hoursBefore !== hoursAfter
  )
    lines.push(
      `About ${hoursText(hoursAfter)} a week ahead, was ${hoursText(hoursBefore)}.`
    )

  const oldDays = daysOfWorkouts(current, today)
  const newDays = daysOfWorkouts(draft, today)
  const changed = [...new Set([...oldDays.keys(), ...newDays.keys()])].filter(
    (day) => (oldDays.get(day) ?? []).join() !== (newDays.get(day) ?? []).join()
  )
  changed.sort()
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
