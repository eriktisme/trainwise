import type {
  ChooseWorkoutOption,
  PlannedWorkout,
  WorkoutOption,
} from '@repo/contracts'

import * as schema from '@/db/schema'
import {
  formatDay,
  formatDuration,
  formatLongDay,
  formatTime,
  formatWeekday,
  keepTogether,
} from '@/format/format'

import { dayOf } from '@/time-off/rules'
import type { PhoneDatabase } from '@/update/update'

import { dateOf } from './days'
import { spokenDetail, workoutTitle } from './workout'

type Kind = ChooseWorkoutOption['kind']

/** What choosing an option sends, but for the Proposal's ID, which choosing makes. */
export type Choice = Omit<ChooseWorkoutOption, 'proposalId'>

export interface OptionRow {
  readonly key: string
  readonly title: string
  readonly detail: string
  /** What it does to the Week's planned Training Load and time. */
  readonly effect: string
  /** The whole row as VoiceOver reads it. */
  readonly spoken: string
  readonly choice: Choice
}

export interface OptionGroup {
  readonly label: string
  readonly rows: readonly OptionRow[]
}

export interface LeftOutRow {
  readonly key: string
  readonly title: string
  readonly why: string
}

export interface OptionsView {
  readonly groups: readonly OptionGroup[]
  readonly leftOut: readonly LeftOutRow[]
}

/** The Workout being changed, with its Week as the current plan holds it. */
export interface ChangedWorkout {
  readonly workout: PlannedWorkout & { readonly id: string }
  readonly week: {
    readonly trainingLoad: number
    readonly minutes: number
    readonly workouts: readonly PlannedWorkout[]
  }
}

const GROUPS: readonly { readonly kind: Kind; readonly label: string }[] = [
  { kind: 'move', label: 'Move it' },
  { kind: 'swap', label: 'Swap it' },
  { kind: 'shorten', label: 'Shorten it' },
  { kind: 'ease', label: 'Make it easier' },
]

const isKind = (kind: string): kind is Kind =>
  GROUPS.some((group) => group.kind === kind)

// "Long ride" reads "long ride" inside a sentence, but "VO2max intervals" keeps its capitals.
const lower = (title: string): string =>
  /^[A-Z][a-z]/.test(title) ? title[0]?.toLowerCase() + title.slice(1) : title

const weekdayOf = (day: string) => formatWeekday(dateOf(day))

const titleOf = (workout: PlannedWorkout) => workoutTitle(workout, undefined)

/*
 * Words for each rule an option would break, keyed by the engine's code,
 * with the day it breaks it on; one this build has no words for is left out.
 */
const BREAK_WORDS: Readonly<
  Record<string, (day: string, others: readonly PlannedWorkout[]) => string>
> = {
  'too-many-on-day': (day, others) => {
    const there = others.filter((w) => w.date === day)
    return there.length === 1 && there[0] !== undefined
      ? `${weekdayOf(day)} already has your ${lower(titleOf(there[0]))}, and a day takes one hard or long session at most.`
      : `${weekdayOf(day)} already has as much as one day takes.`
  },
  'hard-days-together': () =>
    'No hard session right next to another hard or long day.',
  'rest-day': (day) => `${weekdayOf(day)} is one of your rest days.`,
  interruption: (day) => `${weekdayOf(day)} is during your time off.`,
  restriction: (day) =>
    `${weekdayOf(day)} falls in time off that limits what you train.`,
  'easy-restart': () => 'Your first days back after time off stay easy.',
  'no-gym': () => 'You have no gym for this strength session.',
  'load-limit': () => 'Your week would build load faster than is safe.',
  hours: () => 'Your week would run past the hours you have.',
}

/** Why an option is left out, in a sentence or two, each rule it breaks named once. */
export const whyLeftOut = (
  breaks: WorkoutOption['breaks'],
  others: readonly PlannedWorkout[]
): string => {
  const seen = new Set<string>()
  const lines = breaks.flatMap(({ code, date }) => {
    const words = BREAK_WORDS[code]
    if (words === undefined || seen.has(code)) return []
    seen.add(code)
    return [words(date, others)]
  })
  return lines.length === 0
    ? 'It would break a rule that keeps your week sound.'
    : lines.slice(0, 2).join(' ')
}

const optionWords = (
  option: WorkoutOption & { readonly kind: Kind },
  { workout, week }: ChangedWorkout
): { readonly title: string; readonly detail: string } => {
  const title = titleOf(workout)
  const minutes = formatDuration(option.minutes * 60)
  switch (option.kind) {
    case 'move': {
      const there = week.workouts.filter(
        (w) => w.date === option.date && w.kind !== 'goal-event'
      )
      return {
        title: `Move to ${formatLongDay(dateOf(option.date))}`,
        detail:
          there.length === 0
            ? `${weekdayOf(option.date)} has nothing planned.`
            : `It shares the day with your ${there.map((w) => lower(titleOf(w))).join(' and ')}.`,
      }
    }
    case 'swap': {
      const other = week.workouts.find((w) => w.id === option.swapWith)
      const otherTitle = other === undefined ? 'workout' : lower(titleOf(other))
      return {
        title: `Swap with ${weekdayOf(option.date)}’s ${otherTitle}`,
        detail: `${title} on ${weekdayOf(option.date)}, ${otherTitle} on ${weekdayOf(workout.date)}.`,
      }
    }
    case 'shorten':
      return {
        title: `${title} · ${minutes}`,
        detail: `In place of ${formatDuration((workout.minutes ?? 0) * 60)}.`,
      }
    // Ease, the last kind there is.
    default:
      return {
        title: `Easier · ${minutes}`,
        detail:
          workout.sport === 'strength'
            ? 'Fewer, lighter sets in place of the full session.'
            : `All of it easy, in place of the ${lower(title)}.`,
      }
  }
}

const effectOf = (
  option: WorkoutOption,
  week: ChangedWorkout['week']
): string => {
  const load = {
    before: Math.round(week.trainingLoad),
    after: Math.round(option.weekTrainingLoad),
  }
  const time = {
    before: formatDuration(week.minutes * 60),
    after: formatDuration(option.weekMinutes * 60),
  }
  return load.before === load.after && time.before === time.after
    ? keepTogether(`stays at load ${load.before} · ${time.before}`)
    : keepTogether(
        `load ${load.before} → ${load.after} · ${time.before} → ${time.after}`
      )
}

const keyOf = (option: WorkoutOption) =>
  `${option.kind} ${option.date} ${option.swapWith ?? ''}`

/**
 * A Workout's options as its screen lists them: those offered grouped as
 * move, swap, shorten and make easier, each with what it does to the Week,
 * then those left out with why. A kind this build has no words for is
 * skipped, as the contract allows.
 */
export const optionsView = (
  options: readonly WorkoutOption[],
  changed: ChangedWorkout
): OptionsView => {
  const known = options.flatMap((option) =>
    isKind(option.kind) ? [{ ...option, kind: option.kind }] : []
  )
  const groups = GROUPS.flatMap(({ kind, label }) => {
    const rows = known
      .filter((option) => option.kind === kind && option.breaks.length === 0)
      .map((option): OptionRow => {
        const { title, detail } = optionWords(option, changed)
        const effect = effectOf(option, changed.week)
        return {
          key: keyOf(option),
          title,
          detail,
          effect,
          spoken: spokenDetail(`${title}. ${detail} Week ${effect}.`),
          choice: {
            workoutId: changed.workout.id,
            kind,
            date: option.date,
            swapWith: option.swapWith,
          },
        }
      })
    return rows.length === 0 ? [] : [{ label, rows }]
  })
  const leftOut = known
    .filter((option) => option.breaks.length > 0)
    .map((option) => ({
      key: keyOf(option),
      title: optionWords(option, changed).title,
      why: whyLeftOut(option.breaks, changed.week.workouts),
    }))
  return { groups, leftOut }
}

/** "These were checked at 09:30.", or on the day they were when not today. */
export const checkedWords = (checkedAt: Date, today: string): string =>
  dayOf(checkedAt) === today
    ? `These were checked at ${formatTime(checkedAt)}.`
    : `These were checked on ${formatDay(checkedAt, dateOf(today))}.`

type Dated = { readonly id?: string; readonly date: string }

/**
 * Whether a Workout can still change by hand: the last Update brought its
 * options, its day has not passed, and nothing has been done for it, nor,
 * for one of today, for any Workout of today, as TrainWise refuses those.
 */
export const canChange = (
  workout: Dated,
  {
    withOptions,
    today,
    done,
    week,
  }: {
    readonly withOptions: ReadonlySet<string>
    readonly today: string
    /** The IDs of the Workouts an Activity carried out. */
    readonly done: ReadonlySet<string>
    /** The Workouts of its Week. */
    readonly week: readonly Dated[]
  }
): boolean =>
  workout.id !== undefined &&
  withOptions.has(workout.id) &&
  workout.date >= today &&
  !done.has(workout.id) &&
  (workout.date !== today ||
    !week.some(
      ({ id, date }) => date === today && id !== undefined && done.has(id)
    ))

export const WORKOUT_OPTION_TABLES = [schema.workoutOptions]

/** The options the last Update brought, for each Workout that has them. */
export const readWorkoutOptions = (db: PhoneDatabase) =>
  db.select().from(schema.workoutOptions).all()
