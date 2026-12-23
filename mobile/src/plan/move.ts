import type {
  ApplyWorkoutOption,
  PlannedPhase,
  PlannedWorkout,
  WorkoutOption,
} from '@repo/contracts'

import { formatDuration, formatWeekday, keepTogether } from '@/format/format'

import { addDays, dateOf, dayOf as dayOfTime, endOfNextWeek } from './days'
import { workoutTitle } from './workout'

/** What applying one way sends, but for the change's ID, which applying makes. */
export type HandChoice = Omit<ApplyWorkoutOption, 'changeId'>

/** Why a Workout cannot move now, or `open` when it can. */
export type MoveState =
  /** Its day has passed, or something today is done. */
  | 'gone'
  /** It is past the end of next Week. */
  | 'later'
  /** No Update has brought its checked days yet. */
  | 'none'
  /** Its checked days came with an Update made on an earlier day. */
  | 'stale'
  /** A change made offline could have changed what it may do, until an Update checks it. */
  | 'locked'
  | 'open'

/** Another Workout on a day, as a day of the list names it. */
export interface Held {
  readonly id: string | undefined
  readonly title: string
  readonly line: string
}

/** One way to change the Workout on a day: its words and what applying it sends. */
export interface DayAction {
  readonly label: string
  /** What it does to the Week, such as "load 412 → 391 · 8h 40m". */
  readonly effect: string
  readonly choice: HandChoice
}

export interface DayRow {
  readonly day: string
  /** "Thu", and "17", as the list shows them. */
  readonly weekday: string
  readonly date: string
  /** Whether the next Week starts here, so the list marks it. */
  readonly nextWeek: boolean
  readonly holds: readonly Held[]
  /**
   * `from` is its own day; `back` the day a change by hand took it from,
   * always open; `allowed` and `refused` as checked; `waiting` while
   * moving waits for an Update.
   */
  readonly state: 'from' | 'back' | 'allowed' | 'refused' | 'waiting'
  /** The short line under the day: what a drop does, or why it is refused. */
  readonly line: string | undefined
  /** A move to an empty day, or a share onto a busy one. */
  readonly move: DayAction | undefined
  readonly swaps: readonly DayAction[]
  /** For `back`: the change to undo, or null when an Update already confirmed it, so a move takes it back. */
  readonly undo: string | null | undefined
  /** The whole row as VoiceOver reads it. */
  readonly spoken: string
}

export interface MoveView {
  readonly workoutId: string
  readonly state: MoveState
  readonly title: string
  readonly days: readonly DayRow[]
  /** True when no day in reach takes it, so the screen says so. */
  readonly noneFits: boolean
  readonly shorten: DayAction | undefined
  readonly ease: DayAction | undefined
}

export interface MoveFacts {
  readonly workout: PlannedWorkout & { readonly id: string }
  /** The current Version's Phases, as shown, with changes not yet confirmed. */
  readonly phases: readonly PlannedPhase[]
  readonly today: string
  /** Whether an Activity already stood in for a Workout of today. */
  readonly doneToday: boolean
  /** Whether an Activity stood in for this one. */
  readonly done: boolean
  readonly stored:
    | { readonly options: readonly WorkoutOption[]; readonly checkedAt: Date }
    | undefined
  readonly locked: boolean
  /** The day a change by hand took it from, and that change's ID while no Update has confirmed it. */
  readonly back:
    | { readonly day: string; readonly undo: string | null }
    | undefined
  /** Whether a change by hand to it waits to be confirmed by an Update. */
  readonly pending: boolean
  /** The Week's Training Load and minutes now, for what an option does to it. */
  readonly week: { readonly trainingLoad: number; readonly minutes: number }
}

// "Long ride" reads "long ride" inside a sentence, but "VO2max intervals" keeps its capitals.
export const lower = (title: string): string =>
  /^[A-Z][a-z]/.test(title) ? title[0]?.toLowerCase() + title.slice(1) : title

const titleOf = (workout: PlannedWorkout) => workoutTitle(workout, undefined)

const weekdayOf = (day: string) => formatWeekday(dateOf(day))

/*
 * The short line each rule gives a refused day, in the words
 * docs/plan/change-a-workout.mdx uses, keyed by the engine's code; one
 * this build has no words for still says the day breaks a rule.
 */
const RULE_LINES: Readonly<
  Record<
    string,
    (facts: {
      readonly holds: readonly Held[]
      readonly nextWeek: boolean
    }) => string
  >
> = {
  'too-many-on-day': ({ holds }) =>
    holds.length === 1 && holds[0] !== undefined
      ? `Has your ${lower(holds[0].title)}, and a day takes one hard or long session at most`
      : 'Already has as much as one day takes',
  'hard-days-together': () =>
    'No hard session next to another hard or long day',
  'rest-day': () => 'One of your rest days',
  interruption: () => 'During your time off',
  restriction: () => 'In time off that limits what you train',
  'easy-restart': () => 'Your first days back after time off stay easy',
  'no-gym': () => 'You have no gym for this session',
  'run-length': () =>
    'Too big a step up from your longest run in the 30 days before it',
  'load-limit': ({ nextWeek }) =>
    `${nextWeek ? 'Next' : 'This'} week would build load faster than we plan for`,
  hours: ({ nextWeek }) =>
    `${nextWeek ? 'Next' : 'This'} week would run past the hours you have`,
}

const WEEK_RULES = new Set(['load-limit', 'hours'])

const ruleLine = (
  breaks: WorkoutOption['breaks'],
  facts: { readonly holds: readonly Held[]; readonly nextWeek: boolean }
): string => {
  // A day rule says most about the day itself, so it comes before the Week's.
  const first = breaks.find(({ code }) => !WEEK_RULES.has(code)) ?? breaks[0]
  const words = first === undefined ? undefined : RULE_LINES[first.code]
  return words === undefined
    ? 'It would break a rule that keeps your week sound'
    : words(facts)
}

const effectOf = (option: WorkoutOption, week: MoveFacts['week']): string => {
  const load = [
    Math.round(week.trainingLoad),
    Math.round(option.weekTrainingLoad),
  ]
  const time = [
    formatDuration(week.minutes * 60),
    formatDuration(option.weekMinutes * 60),
  ]
  return load[0] === load[1] && time[0] === time[1]
    ? keepTogether(`Your week stays at load ${load[0]} · ${time[0]}`)
    : keepTogether(
        `Week load ${load[0]} → ${load[1]} · ${time[0]} → ${time[1]}`
      )
}

const lineOf = (workout: PlannedWorkout): string =>
  workout.minutes === null
    ? titleOf(workout)
    : `${titleOf(workout)} ${formatDuration(workout.minutes * 60)}`

/** Whether the Workout's checked days came with an Update made on an earlier day than today. */
export const isStale = (checkedAt: Date, today: string): boolean =>
  dayOfTime(checkedAt) < today

const stateOf = (facts: MoveFacts): MoveState => {
  const { workout, today, stored } = facts
  if (
    workout.date < today ||
    facts.done ||
    (workout.date === today && facts.doneToday) ||
    workout.kind === 'goal-event'
  )
    return 'gone'
  if (workout.date > endOfNextWeek(today)) return 'later'
  if (stored === undefined) return facts.back === undefined ? 'none' : 'locked'
  if (isStale(stored.checkedAt, today)) return 'stale'
  return facts.locked ? 'locked' : 'open'
}

/**
 * Every day a Workout may reach, from today to the end of next Week, as the
 * hold and the sheet show them: its own day, each day allowed with what a
 * drop does, and each day refused with why, from the days the last Update
 * checked, so it all works without signal. While moving waits for an
 * Update, only the day a change by hand took it from stays open.
 */
export const moveView = (facts: MoveFacts): MoveView => {
  const { workout, phases, today, stored, back } = facts
  const state = stateOf(facts)
  const title = titleOf(workout)
  const options = state === 'open' ? (stored?.options ?? []) : []
  const workouts = phases.flatMap((phase) =>
    phase.weeks.flatMap((week) => week.workouts)
  )
  const last = endOfNextWeek(today)
  const nextMonday = addDays(endOfNextWeek(today), -6)
  const days: DayRow[] = []
  for (let day = today; day <= last; day = addDays(day, 1)) {
    const holds = workouts
      .filter((each) => each.date === day && each.id !== workout.id)
      .map((each) => ({
        id: each.id,
        title: titleOf(each),
        line: lineOf(each),
      }))
    const nextWeek = day >= nextMonday
    const weekday = weekdayOf(day)
    const named = {
      weekday: weekday.slice(0, 3),
      date: String(dateOf(day).getDate()),
    }
    const offered = options.filter(
      (option) => option.date === day && option.breaks.length === 0
    )
    const moveOption = options.find(
      (option) =>
        option.date === day &&
        (option.kind === 'move' || option.kind === 'share')
    )
    const move = offered.find(
      (option) => option.kind === 'move' || option.kind === 'share'
    )
    const swaps = offered.filter((option) => option.kind === 'swap')
    const actionOf = (option: WorkoutOption): DayAction => {
      const other = workouts.find((each) => each.id === option.swapWith)
      return {
        label:
          option.kind === 'swap'
            ? `Swap: ${lower(other === undefined ? 'workout' : titleOf(other))} to ${weekdayOf(workout.date)}`
            : option.kind === 'share'
              ? `Both on ${weekday}`
              : `Move to ${weekday}`,
        effect: effectOf(option, facts.week),
        choice: {
          workoutId: workout.id,
          kind: option.kind as HandChoice['kind'],
          date: option.date,
          swapWith: option.swapWith,
        },
      }
    }
    const isBack =
      back !== undefined && back.day === day && day !== workout.date
    const rowState: DayRow['state'] =
      day === workout.date
        ? 'from'
        : isBack
          ? 'back'
          : state !== 'open'
            ? 'waiting'
            : move !== undefined || swaps.length > 0
              ? 'allowed'
              : 'refused'
    const line =
      rowState === 'from'
        ? 'Moving from here'
        : rowState === 'back'
          ? 'Back where it was'
          : rowState === 'waiting'
            ? undefined
            : rowState === 'allowed'
              ? move !== undefined && swaps.length > 0
                ? `Swap, or both on ${weekday}`
                : swaps.length > 0
                  ? 'Swap'
                  : move?.kind === 'share'
                    ? `Both on ${weekday}`
                    : 'Move here'
              : moveOption !== undefined
                ? ruleLine(moveOption.breaks, { holds, nextWeek })
                : day <= today
                  ? 'Nothing moves onto today'
                  : workout.date === today
                    ? 'Today’s workout moves only within this week'
                    : 'Outside your plan'
    const spokenHolds =
      holds.length === 0
        ? 'nothing planned'
        : holds.map(({ line: each }) => each).join(', ')
    days.push({
      day,
      ...named,
      nextWeek: day === nextMonday,
      holds,
      state: rowState,
      line,
      move: isBack
        ? {
            label: `Back to ${weekday}`,
            effect: '',
            choice: {
              workoutId: workout.id,
              kind: holds.length === 0 ? 'move' : 'share',
              date: day,
              swapWith: null,
            },
          }
        : move === undefined
          ? undefined
          : actionOf(move),
      swaps: isBack ? [] : swaps.map(actionOf),
      undo: isBack ? back.undo : undefined,
      spoken: [
        `${weekday} ${named.date}`,
        spokenHolds,
        rowState === 'refused'
          ? `refused. ${line ?? ''}`
          : (line ?? 'waits for an update'),
      ].join(', '),
    })
  }
  const kindOf = (kind: string) =>
    options.find((option) => option.kind === kind && option.breaks.length === 0)
  const shortened = kindOf('shorten')
  const eased = kindOf('ease')
  const change = (option: WorkoutOption | undefined, label: string) =>
    option === undefined
      ? undefined
      : {
          label,
          effect: effectOf(option, facts.week),
          choice: {
            workoutId: workout.id,
            kind: option.kind as HandChoice['kind'],
            date: option.date,
            swapWith: null,
          },
        }
  return {
    workoutId: workout.id,
    state,
    title,
    days,
    noneFits:
      state === 'open' &&
      !days.some(({ state: each }) => each === 'allowed' || each === 'back'),
    shorten: change(
      shortened,
      shortened === undefined
        ? ''
        : `Shorten to ${formatDuration(shortened.minutes * 60)}`
    ),
    ease: change(
      eased,
      workout.sport === 'strength'
        ? 'Make it easier: fewer, lighter sets'
        : `Make it easier: all of it easy`
    ),
  }
}

/** What the Undo toast says a change did, such as "Moved: threshold run to Thursday." */
export const changedWords = (
  workout: PlannedWorkout,
  choice: HandChoice,
  other: PlannedWorkout | undefined
): string => {
  const title = lower(titleOf(workout))
  const to = weekdayOf(choice.date)
  switch (choice.kind) {
    case 'move':
      return `Moved: ${title} to ${to}.`
    case 'share':
      return other === undefined
        ? `Moved: ${title} to ${to}.`
        : `Both on ${to}: ${title} and ${lower(titleOf(other))}.`
    case 'swap':
      return `Swapped: ${title} ${to}, ${lower(other === undefined ? 'workout' : titleOf(other))} ${weekdayOf(workout.date)}.`
    case 'shorten':
      return `Shortened: ${title}.`
    default:
      return `Made easier: ${title}.`
  }
}
