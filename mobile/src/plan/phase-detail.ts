import type { PlannedPhase, PlannedWeek, PlannedWorkout } from '@repo/contracts'

import {
  formatDayOfYear,
  formatDays,
  formatDuration,
  formatHours,
} from '@/format/format'

import { addDays, dateOf } from './days'
import { PHASE_PURPOSES, phaseNames, weeklyHours } from './season'
import { doneSeconds, type SeasonSpan, type TrainedActivity } from './week'

/** A Week's minutes by what the bars stack: running, cycling, and the rest, such as strength. */
export interface WeekMinutes {
  readonly run: number
  readonly ride: number
  readonly other: number
}

export interface PhaseWeek {
  readonly startsOn: string
  /** "Week 3", its place in the Phase. */
  readonly name: string
  readonly dates: string
  readonly hours: string
  readonly minutes: WeekMinutes
  /** Over, the Week today is in, or still to come. */
  readonly when: 'past' | 'now' | 'ahead'
  readonly note: string
}

export interface PhaseDetail {
  readonly name: string
  readonly dates: string
  /** "8 weeks · 5–8.5 h a week". */
  readonly facts: string
  readonly purpose: string
  /** Which Week of it today is in, when it is. */
  readonly here: { readonly week: number; readonly of: number } | undefined
  readonly over: boolean
  readonly weeks: readonly PhaseWeek[]
  /** "Long run from 1 h 10 to 1 h 40 · Long ride from 2 h 30 to 3 h 30", or empty when neither grows. */
  readonly longest: string
  /** The Phase after it, to step on to. */
  readonly next: { readonly index: number; readonly line: string } | undefined
}

const LONG_NAMES: Readonly<Record<string, string>> = {
  running: 'Long run',
  cycling: 'Long ride',
}

const trains = (workout: PlannedWorkout) => workout.kind !== 'goal-event'

/** A Week's minutes by Sport, for its bar. */
export const minutesOf = (week: PlannedWeek): WeekMinutes => {
  let run = 0
  let ride = 0
  let other = 0
  for (const workout of week.workouts) {
    const minutes = workout.minutes ?? 0
    if (workout.sport === 'running') run += minutes
    else if (workout.sport === 'cycling') ride += minutes
    else other += minutes
  }
  return { run, ride, other }
}

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`

/** "7 h", the Week's planned time to the half hour, as the Season view counts it. */
export const weekHours = (week: PlannedWeek): string =>
  formatHours(Math.round(week.minutes / 30) / 2)

// What a Week still to come holds that a person plans around: a Goal Event, an easier Week, or its long sessions.
const aheadNote = (week: PlannedWeek): string => {
  if (week.workouts.some(({ kind }) => kind === 'goal-event'))
    return 'Goal event week'
  if (week.workouts.filter(trains).length === 0) return 'No workouts'
  if (week.kind === 'recovery') return 'Easier week'
  const longs = ['running', 'cycling'].flatMap((sport) => {
    const most = Math.max(
      0,
      ...week.workouts
        .filter((each) => each.sport === sport && each.kind === 'long')
        .map((each) => each.minutes ?? 0)
    )
    return most === 0
      ? []
      : [`${LONG_NAMES[sport]} ${formatDuration(most * 60)}`]
  })
  return longs.length > 0
    ? longs.join(' · ')
    : plural(week.workouts.filter(trains).length, 'workout', 'workouts')
}

// How far each long session grows across the Phase, from its first to its longest.
const growth = (phase: PlannedPhase): string =>
  ['running', 'cycling']
    .flatMap((sport) => {
      const longs = phase.weeks.flatMap((week) =>
        week.workouts.filter(
          (each) => each.sport === sport && each.kind === 'long'
        )
      )
      const first = longs[0]?.minutes ?? 0
      const most = Math.max(0, ...longs.map((each) => each.minutes ?? 0))
      return most > first && first > 0
        ? [
            `${LONG_NAMES[sport]} from ${formatDuration(first * 60)} to ${formatDuration(most * 60)}`,
          ]
        : []
    })
    .join(' · ')

/**
 * One Phase of a Season Plan week by week, for its own screen: what each Week
 * holds, and for a Week that has begun, what the Athlete trained in it.
 */
export const phaseDetail = (
  phases: readonly PlannedPhase[],
  index: number,
  {
    today,
    done,
    trained,
    season,
  }: {
    /** YYYY-MM-DD. */
    readonly today: string
    /** The IDs of the Workouts an Activity carried out. */
    readonly done: ReadonlySet<string>
    readonly trained: readonly TrainedActivity[]
    /** The days the plan covers, which alone count towards a Week's time trained. */
    readonly season: SeasonSpan
  }
): PhaseDetail | undefined => {
  const phase = phases[index]
  if (phase === undefined) return undefined
  const now = dateOf(today)
  const names = phaseNames(phases)
  const at = phase.weeks.findIndex(
    (week) => week.startsOn <= today && today < addDays(week.startsOn, 7)
  )
  const weeks = phase.weeks.map((week, number): PhaseWeek => {
    const when =
      number === at ? 'now' : week.startsOn < today ? 'past' : 'ahead'
    const workouts = week.workouts.filter(trains)
    const doneCount = workouts.filter(
      ({ id }) => id !== undefined && done.has(id)
    ).length
    const seconds = doneSeconds(trained, week, season)
    const note =
      when === 'now'
        ? `This week · ${doneCount} of ${plural(workouts.length, 'workout', 'workouts')} done`
        : when === 'past'
          ? seconds === 0
            ? 'Nothing trained'
            : `Trained ${formatDuration(seconds)}`
          : aheadNote(week)
    return {
      startsOn: week.startsOn,
      name: `Week ${number + 1}`,
      dates: formatDays(
        dateOf(week.startsOn),
        dateOf(addDays(week.startsOn, 6)),
        now
      ),
      hours: weekHours(week),
      minutes: minutesOf(week),
      when,
      note,
    }
  })
  const after = phases[index + 1]
  const hours = weeklyHours(phase.weeks)
  return {
    name: names[index] ?? phase.kind,
    dates: formatDays(dateOf(phase.startsOn), dateOf(phase.endsOn), now),
    facts: [plural(phase.weeks.length, 'week', 'weeks'), hours]
      .filter((part) => part !== '')
      .join(' · '),
    purpose: PHASE_PURPOSES[phase.kind] ?? '',
    here: at === -1 ? undefined : { week: at + 1, of: phase.weeks.length },
    over: phase.endsOn < today,
    weeks,
    longest: growth(phase),
    next:
      after === undefined
        ? undefined
        : {
            index: index + 1,
            line: `Next: ${names[index + 1] ?? after.kind}, from ${formatDayOfYear(dateOf(after.startsOn), now)}`,
          },
  }
}
