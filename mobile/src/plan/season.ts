import type {
  Interruption,
  PlannedPhase,
  PlannedWeek,
  PlannedWorkout,
} from '@repo/contracts'

import {
  formatDay,
  formatDayOfYear,
  formatDays,
  formatDuration,
} from '@/format/format'
import { TYPE_NAMES } from '@/time-off/rules'

import { addDays, dateOf } from './days'

export const PHASE_NAMES: Readonly<Record<string, string>> = {
  base: 'Base',
  build: 'Build',
  peak: 'Peak',
  taper: 'Taper',
  recovery: 'Recovery',
}

// What each Phase is for, in the Training Engine's terms, from backend/domain/engine/README.md.
export const PHASE_PURPOSES: Readonly<Record<string, string>> = {
  base: 'Mostly easy hours in both sports, growing week by week.',
  build: 'Harder sessions join the long ones, and the load climbs.',
  peak: 'Sessions most like the goal event, at the highest load.',
  taper: 'Less volume with some speed kept, so you arrive fresh.',
  recovery: 'Easy days after the goal event, then training builds again.',
}

/** "Build", or "Build 2" when the season has more than one. */
export const phaseNames = (phases: readonly PlannedPhase[]): string[] => {
  const seen = new Map<string, number>()
  return phases.map(({ kind }) => {
    const name = PHASE_NAMES[kind] ?? kind
    const total = phases.filter((each) => each.kind === kind).length
    const number = (seen.get(kind) ?? 0) + 1
    seen.set(kind, number)
    return total > 1 ? `${name} ${number}` : name
  })
}

const workoutsOf = (weeks: readonly PlannedWeek[]): PlannedWorkout[] =>
  weeks.flatMap((week) => week.workouts)

/** Running's and cycling's share of the endurance Training Load, in whole percent, or undefined with none. */
export const runRideShare = (
  weeks: readonly PlannedWeek[]
): { readonly run: number; readonly ride: number } | undefined => {
  let run = 0
  let ride = 0
  for (const { sport, trainingLoad } of workoutsOf(weeks)) {
    if (sport === 'running') run += trainingLoad ?? 0
    if (sport === 'cycling') ride += trainingLoad ?? 0
  }
  if (run + ride === 0) return undefined
  const runShare = Math.round((100 * run) / (run + ride))
  return { run: runShare, ride: 100 - runShare }
}

const halfHours = (minutes: number) => Math.round(minutes / 30) / 2

const hoursText = (hours: number) =>
  Number.isInteger(hours) ? String(hours) : hours.toFixed(1)

/** "7–8 h a week", the lightest and heaviest Week, to the half hour. */
export const weeklyHours = (weeks: readonly PlannedWeek[]): string => {
  if (weeks.length === 0) return ''
  const hours = weeks.map((week) => halfHours(week.minutes))
  const low = Math.min(...hours)
  const high = Math.max(...hours)
  return low === high
    ? `${hoursText(low)} h a week`
    : `${hoursText(low)}–${hoursText(high)} h a week`
}

const spanText = (startsOn: string, endsOn: string, today: Date) =>
  startsOn === endsOn
    ? formatDayOfYear(dateOf(startsOn), today)
    : formatDays(dateOf(startsOn), dateOf(endsOn), today)

export interface GoalEventFacts {
  readonly id: string
  readonly name: string
  readonly priority: string
}

/** One line of the season, in the order the days come: a Phase, time off or a Goal Event. */
export type SeasonEntry =
  | {
      readonly kind: 'phase'
      readonly key: string
      /** Its place in the plan, which its own screen opens by. */
      readonly index: number
      /** Each Week's Monday and planned minutes, for the small bars on its line. */
      readonly weekMinutes: readonly {
        readonly startsOn: string
        readonly minutes: number
      }[]
      readonly name: string
      readonly dates: string
      readonly purpose: string
      readonly share:
        | { readonly run: number; readonly ride: number }
        | undefined
      readonly hours: string
      /** Which Week of it today is in, when it is. */
      readonly here: { readonly week: number; readonly of: number } | undefined
      readonly past: boolean
    }
  | {
      readonly kind: 'time-off'
      readonly key: string
      readonly name: string
      readonly dates: string
      readonly purpose: string
    }
  | {
      readonly kind: 'goal-event'
      readonly key: string
      readonly name: string
      readonly dates: string
      readonly purpose: string
    }

const STILL_WORDS = { running: 'run', cycling: 'ride' } as const

// By the Training Engine's rules: until cleared stops everything, whatever else the time off allows.
const allowedWords = ({
  restriction,
  endsOn,
  stillPossible = [],
}: Interruption): string => {
  if (endsOn === null) return 'No workouts planned.'
  if (restriction !== null) return 'Only what your doctor allows.'
  return stillPossible.length === 0
    ? 'No workouts planned.'
    : `You can still ${stillPossible.map((sport) => STILL_WORDS[sport]).join(' and ')}.`
}

const timeOffPurpose = (timeOff: Interruption): string =>
  `${allowedWords(timeOff)} Nothing missed is made up afterwards.`

const ORDER = { phase: 0, 'time-off': 1, 'goal-event': 2 } as const

/**
 * The season phase by phase, with the time off and Goal Events inside it, in
 * the order they come, for the Season view.
 */
export const seasonEntries = ({
  phases,
  goalEvents,
  timeOff,
  today,
}: {
  readonly phases: readonly PlannedPhase[]
  readonly goalEvents: readonly GoalEventFacts[]
  readonly timeOff: readonly Interruption[]
  /** YYYY-MM-DD. */
  readonly today: string
}): SeasonEntry[] => {
  const now = dateOf(today)
  const names = phaseNames(phases)
  const first = phases[0]?.startsOn
  const last = phases.at(-1)?.endsOn
  const entries: (SeasonEntry & { readonly on: string })[] = phases.map(
    (phase, index) => {
      const at = phase.weeks.findIndex(
        (week) => week.startsOn <= today && today < addDays(week.startsOn, 7)
      )
      return {
        kind: 'phase',
        key: `phase-${index}`,
        index,
        weekMinutes: phase.weeks.map(({ startsOn, minutes }) => ({
          startsOn,
          minutes,
        })),
        on: phase.startsOn,
        name: names[index] ?? phase.kind,
        dates: spanText(phase.startsOn, phase.endsOn, now),
        purpose: PHASE_PURPOSES[phase.kind] ?? '',
        share: runRideShare(phase.weeks),
        hours: weeklyHours(phase.weeks),
        here: at === -1 ? undefined : { week: at + 1, of: phase.weeks.length },
        past: phase.endsOn < today,
      }
    }
  )
  if (first !== undefined && last !== undefined) {
    for (const off of timeOff) {
      const ends = off.endsOn ?? last
      if (ends < first || off.startsOn > last || ends < today) continue
      entries.push({
        kind: 'time-off',
        key: `time-off-${off.id}`,
        on: off.startsOn,
        name: `Time off · ${TYPE_NAMES[off.type].toLowerCase()}`,
        dates:
          off.endsOn === null
            ? `From ${formatDayOfYear(dateOf(off.startsOn), now)}, until you're cleared`
            : spanText(off.startsOn, off.endsOn, now),
        purpose: timeOffPurpose(off),
      })
    }
  }
  const events = new Map(goalEvents.map((event) => [event.id, event]))
  for (const workout of phases.flatMap((phase) => workoutsOf(phase.weeks))) {
    if (workout.goalEventId === null) continue
    const event = events.get(workout.goalEventId)
    entries.push({
      kind: 'goal-event',
      key: `goal-event-${workout.goalEventId}`,
      on: workout.date,
      name:
        event === undefined
          ? 'Goal event'
          : `${event.name} · ${event.priority}`,
      dates: formatDayOfYear(dateOf(workout.date), now),
      purpose: 'Goal event.',
    })
  }
  entries.sort((a, b) =>
    a.on === b.on ? ORDER[a.kind] - ORDER[b.kind] : a.on < b.on ? -1 : 1
  )
  return entries
}

export interface Milestone {
  readonly key: string
  readonly title: string
  readonly day: string
}

const LONGEST: Readonly<Record<string, string>> = {
  running: 'Longest run',
  cycling: 'Longest ride',
}

/**
 * The days that mark the season's progress, still ahead: the first time the
 * long run and the long ride reach their longest, and the day each taper starts.
 */
export const milestones = (
  phases: readonly PlannedPhase[],
  today: string
): Milestone[] => {
  const now = dateOf(today)
  const found: (Milestone & { readonly on: string })[] = []
  const workouts = phases.flatMap((phase) => workoutsOf(phase.weeks))
  for (const sport of ['running', 'cycling'] as const) {
    const longs = workouts.filter(
      (each) => each.sport === sport && each.kind === 'long'
    )
    const most = Math.max(0, ...longs.map((each) => each.minutes ?? 0))
    const first = longs.find((each) => each.minutes === most)
    if (first !== undefined && first.date >= today)
      found.push({
        key: `longest-${sport}`,
        on: first.date,
        title: `${LONGEST[sport]}, ${formatDuration(most * 60)}`,
        day: formatDay(dateOf(first.date), now),
      })
  }
  phases.forEach((phase, index) => {
    if (phase.kind === 'taper' && phase.startsOn >= today)
      found.push({
        key: `taper-${index}`,
        on: phase.startsOn,
        title: 'Taper starts',
        day: formatDay(dateOf(phase.startsOn), now),
      })
  })
  found.sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0))
  return found
}
