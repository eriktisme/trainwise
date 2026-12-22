import { buildBackGradually } from './build-back'
import { atShortest } from './shortest'
import { changeChecker, type Violation } from './check'
import { type Day, dayNumber, dayOf } from './days'
import { exercisesFor } from './exercises'
import { withPreferences } from './preferences'
import type { EnduranceSport, PlanInput } from './inputs'
import { BANDS, loadOf, STRENGTH_FACTOR } from './intensity'
import {
  type EnduranceWorkout,
  type Reason,
  type ReasonCode,
  reason,
  type SeasonPlan,
  type Step,
  type Week,
  type Workout,
} from './plan'
import { EASY_LEAST_MINUTES, EASY_MOST_MINUTES } from './rules'
import { hasTargets, targetsFor } from './targets'
import { TEMPLATES, type TemplateName } from './templates'

/** How a Workout Option changes a Workout: `share` moves it onto a day that already has a Workout, both kept there. */
export type OptionKind = 'move' | 'swap' | 'share' | 'shorten' | 'ease'

/** One Workout an option changes, as the plan has it and as it would be. */
export interface OptionChange {
  readonly from: Workout
  readonly to: Workout
}

/** A checked way to change a Workout by hand, offered only when it breaks no rule. */
export interface WorkoutOption {
  readonly kind: OptionKind
  /** The Workout chosen first, then for a swap the one it trades days with. */
  readonly changes: readonly OptionChange[]
  /** The later Workouts trimmed so the load builds back gradually, which the Proposal changes too. */
  readonly buildsBack: readonly OptionChange[]
  /** Why it would be made, for the Proposal choosing it drafts. */
  readonly reason: Reason
  /** The Week's Training Load and minutes once it is made. */
  readonly week: { readonly trainingLoad: number; readonly minutes: number }
  /** The rules it would break; empty when it is offered. */
  readonly violations: readonly Violation[]
}

/** An easy or long session keeps this share of its minutes when shortened: our choice. */
export const SHORTENED_SHARE = 2 / 3

/** A shortening offered or proposed takes at least this many minutes off; the engine never changes a session's length by less, rounding it to 5 and trimming 5 at a time. */
export const LEAST_CUT_MINUTES = 5

// Why a Workout is on its day, which no longer holds once it moves.
const DAY_CODES: ReadonlySet<ReasonCode> = new Set([
  'preferred-day',
  'double-day',
  'long-day',
  'hard-days-apart',
  'strength-on-hard-day',
  'strength-away-from-key-days',
  'strength-before-long-session',
  'around-goal-event',
  'easy-restart',
])

// Why a Workout is as long as it is, which no longer holds once it is shortened.
const LENGTH_CODES: ReadonlySet<ReasonCode> = new Set([
  'week-load',
  'long-capped',
  'run-capped',
  'intervals-grow',
  'work-capped',
  'hard-shortened',
])

// Why a session is hard, which no longer holds once it is easy.
const HARD_CODES: ReadonlySet<ReasonCode> = new Set([
  ...LENGTH_CODES,
  'hard-session',
  'opener',
  'intensity',
  'no-threshold',
])

// The session without its day, its place and why, so two alike are the same however the Week placed them.
const sessionOf = ({
  date: _date,
  reasons: _reasons,
  ...session
}: Workout): string => {
  const { key: _key, ...rest } = session as typeof session & { key?: string }
  return JSON.stringify(rest)
}

const without = (
  reasons: readonly Reason[],
  codes: ReadonlySet<ReasonCode>
): Reason[] => reasons.filter(({ code }) => !codes.has(code))

const round5 = (minutes: number): number => Math.round(minutes / 5) * 5

/** The Workout on another day, without the reasons for its old one. */
// Its day's reasons, and where it came from, which a later move replaces so only the newest says which day it may have been done on.
const LEFT_BEHIND: ReadonlySet<ReasonCode> = new Set([
  ...DAY_CODES,
  'moved',
  'swapped',
  'swapped-for-readiness',
])

export const moved = (workout: Workout, date: Day, by: Reason): Workout => ({
  ...workout,
  date,
  reasons: [...without(workout.reasons, LEFT_BEHIND), by],
})

const shortenedSteady = (
  workout: EnduranceWorkout,
  main: Step
): EnduranceWorkout | null => {
  const minutes = Math.max(
    EASY_LEAST_MINUTES,
    round5(workout.minutes * SHORTENED_SHARE)
  )
  if (minutes >= workout.minutes) return null
  return {
    ...workout,
    minutes,
    trainingLoad: Math.round(loadOf(minutes, BANDS[main.intensity].factor)),
    main: { ...main, minutes },
    reasons: [
      ...without(workout.reasons, LENGTH_CODES),
      reason('shortened', { from: workout.minutes }),
    ],
  }
}

const shortenedIntervals = (
  workout: EnduranceWorkout
): EnduranceWorkout | null => {
  const shorter = atShortest(workout)
  return shorter === null
    ? null
    : {
        ...shorter,
        reasons: [
          ...without(workout.reasons, LENGTH_CODES),
          reason('shortened', { from: workout.minutes }),
        ],
      }
}

/** An easy or long session at two thirds, or a hard one at its Template's shortest; null for one that cannot be shorter. */
export const shortened = (workout: Workout): EnduranceWorkout | null => {
  if (
    workout.kind === 'goal-event' ||
    workout.kind === 'strength' ||
    workout.kind === 'mobility'
  )
    return null
  return 'repeats' in workout.main
    ? shortenedIntervals(workout)
    : shortenedSteady(workout, workout.main)
}

/** `shortened`, but null when it takes fewer than `LEAST_CUT_MINUTES` off, a change the Athlete would not notice. */
export const noticeablyShortened = (
  workout: Workout
): EnduranceWorkout | null => {
  const to = shortened(workout)
  return to !== null &&
    'minutes' in workout &&
    workout.minutes - to.minutes >= LEAST_CUT_MINUTES
    ? to
    : null
}

const EASY_TEMPLATE: Readonly<Record<EnduranceSport, TemplateName>> = {
  running: 'easy-run',
  cycling: 'endurance-ride',
}

// A hard session as an easy one of the same Sport, never longer than it was nor than an easy session may be.
const easedHard = (input: PlanInput, workout: EnduranceWorkout): Workout => {
  const { sport } = workout
  const minutes = Math.min(
    workout.minutes,
    Math.max(
      EASY_LEAST_MINUTES,
      Math.min(Math.floor(workout.minutes / 5) * 5, EASY_MOST_MINUTES[sport])
    )
  )
  const targets = targetsFor(
    sport,
    'endurance',
    input.thresholds.find((each) => each.sport === sport)
  )
  const main: Step = {
    kind: 'steady',
    minutes,
    intensity: 'endurance',
    targets,
  }
  return {
    ...workout,
    kind: 'easy',
    template: EASY_TEMPLATE[sport],
    minutes,
    trainingLoad: Math.round(loadOf(minutes, BANDS.endurance.factor)),
    warmUp: null,
    main,
    coolDown: null,
    reasons: [
      ...without(workout.reasons, HARD_CODES),
      reason('eased', { from: workout.template }),
      reason('intensity', {
        intensity: 'endurance',
        ...(targets.zone === null
          ? {}
          : { zone: targets.zone.number, by: targets.zone.kind }),
      }),
      ...(hasTargets(targets) ? [] : [reason('no-threshold', { sport })]),
    ],
  }
}

// A 45-minute strength Template eases to 30 minutes, with the equipment and Strength Focus the Athlete has now, not when it was planned.
const FULL_STRENGTH: readonly TemplateName[] = [
  'strength-endurance',
  'bodyweight-strength',
  'bodyweight-power',
  'full-body-endurance',
  'bodyweight-full-body',
  'bodyweight-full-body-power',
]

/** A hard session as an easy one, or full strength as the shorter Template; null for any other. */
export const eased = (input: PlanInput, workout: Workout): Workout | null => {
  if (workout.kind === 'hard') return easedHard(input, workout)
  if (workout.kind !== 'strength' || !FULL_STRENGTH.includes(workout.template))
    return null
  const full = input.strengthFocus === 'full body'
  const shorter = input.availability.gymAccess
    ? full
      ? 'full-body-maintenance'
      : 'strength-maintenance'
    : full
      ? 'bodyweight-full-body-maintenance'
      : 'bodyweight-maintenance'
  const { shape } = TEMPLATES[shorter]
  const preferred = withPreferences(
    exercisesFor(shape.exercises, input.strengthHistory ?? []),
    shape.minutes,
    {
      preferences: input.exercisePreferences,
      gymAccess: input.availability.gymAccess,
      history: input.strengthHistory ?? [],
    }
  )
  return {
    ...workout,
    template: shorter,
    minutes: shape.minutes,
    trainingLoad: Math.round(loadOf(shape.minutes, STRENGTH_FACTOR)),
    exercises: preferred.exercises,
    reasons: [
      ...workout.reasons.filter(
        ({ code }) => code !== 'exercise-liked' && code !== 'exercise-avoided'
      ),
      reason('eased', { from: workout.template }),
      ...preferred.reasons,
    ],
  }
}

// A Week's own Training Load leaves mobility out, as filling it does.
const sizeOf = (w: Workout) =>
  w.kind === 'goal-event'
    ? { load: 0, minutes: 0 }
    : { load: w.kind === 'mobility' ? 0 : w.trainingLoad, minutes: w.minutes }

const inWeek = (week: Week, date: Day): boolean =>
  date >= week.startsOn && dayNumber(date) < dayNumber(week.startsOn) + 7

/** The plan with each change made in the Week its day falls in, each Week's totals moved by what it lost and gained. */
export const withChanges = (
  plan: SeasonPlan,
  changes: readonly OptionChange[]
): SeasonPlan => {
  const byFrom = new Map(changes.map(({ from, to }) => [from, to]))
  const changedWeek = (week: Week): Week => {
    const lost = changes.filter(({ from }) => week.workouts.includes(from))
    // One moved in from another Week, such as by hand into the next.
    const arrived = changes.filter(
      ({ from, to }) => !week.workouts.includes(from) && inWeek(week, to.date)
    )
    if (lost.length === 0 && arrived.length === 0) return week
    const gained = [
      ...lost.flatMap(({ to }) => (inWeek(week, to.date) ? [to] : [])),
      ...arrived.map(({ to }) => to),
    ]
    const delta = (of: 'load' | 'minutes') =>
      gained.reduce((sum, to) => sum + sizeOf(to)[of], 0) -
      lost.reduce((sum, { from }) => sum + sizeOf(from)[of], 0)
    return {
      ...week,
      workouts: [
        ...week.workouts.flatMap((w) => {
          const to = byFrom.get(w)
          if (to === undefined) return [w]
          return inWeek(week, to.date) ? [to] : []
        }),
        ...arrived.map(({ to }) => to),
      ].toSorted((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
      trainingLoad: week.trainingLoad + delta('load'),
      minutes: week.minutes + delta('minutes'),
    }
  }
  return {
    ...plan,
    phases: plan.phases.map((phase) => ({
      ...phase,
      weeks: phase.weeks.map(changedWeek),
    })),
  }
}

/**
 * Every way to change one Workout by hand, each checked by `checkChange`
 * under the Athlete's inputs: moved to another day of its Week, its days
 * swapped with another Workout's, shortened, or made easier. Nothing lands
 * on `today` or before, since today's Workout may already be done, so
 * today's Workout may only move to a later day of its Week, which the caller
 * offers only while nothing today is done; a Goal Event and an earlier
 * Workout have none. One that breaks a rule carries the rules it breaks, so
 * the Athlete can see why it is left out. One that takes load away trims
 * the Weeks after it as `buildBackGradually` does.
 *
 * With `until`, the days in reach are every day after today up to it, in
 * any Week, as the Athlete moves a Workout by hand: a move onto a day that
 * already has a Workout is then a `share`, so the app can ask whether to
 * swap them or keep both there.
 */
export const optionsFor = (
  input: PlanInput,
  plan: SeasonPlan,
  workout: Workout,
  today: Day,
  until?: Day
): WorkoutOption[] => optionsMaker(input, plan, today, until)(workout)

/** `optionsFor` for many Workouts of one plan, which checks that plan once. */
export const optionsMaker = (
  input: PlanInput,
  plan: SeasonPlan,
  today: Day,
  until?: Day
): ((workout: Workout) => WorkoutOption[]) => {
  const check = changeChecker(input, plan)
  const weeks = plan.phases.flatMap((phase) => phase.weeks)
  return (workout) =>
    optionsIn({ input, plan, weeks, check, today, until }, workout)
}

interface Checked {
  readonly input: PlanInput
  readonly plan: SeasonPlan
  readonly weeks: readonly Week[]
  readonly check: (after: SeasonPlan) => Violation[]
  readonly today: Day
  readonly until: Day | undefined
}

// The days a Workout may go to, and the Workouts on them it may trade days with.
const reachOf = (
  { plan, weeks, today, until }: Checked,
  workout: Workout,
  week: Week,
  isToday: boolean
): { readonly days: readonly Day[]; readonly others: readonly Workout[] } => {
  const open = (date: Day) => date > today && date >= plan.startsOn
  const monday = dayNumber(week.startsOn)
  const first = until === undefined || isToday ? monday : dayNumber(today) + 1
  const last = until === undefined || isToday ? monday + 6 : dayNumber(until)
  const days = Array.from({ length: Math.max(last - first + 1, 0) }, (_, i) =>
    dayOf(first + i)
  ).filter(
    (date) =>
      open(date) &&
      date !== workout.date &&
      weeks.some((each) => inWeek(each, date))
  )
  const others =
    until === undefined ? week.workouts : weeks.flatMap((each) => each.workouts)
  return {
    days,
    others: others.filter(
      (other) => other !== workout && days.includes(other.date)
    ),
  }
}

const optionsIn = (checked: Checked, workout: Workout): WorkoutOption[] => {
  const { input, plan, weeks, check, today, until } = checked
  const week = weeks.find((each) => each.workouts.includes(workout))
  if (week === undefined || workout.kind === 'goal-event') return []
  const open = (date: Day) => date > today && date >= plan.startsOn
  const isToday = workout.date === today && today >= plan.startsOn
  if (!open(workout.date) && !isToday) return []
  const { days, others } = reachOf(checked, workout, week, isToday)
  const taken = new Set(others.map((other) => other.date))
  const drafted: Omit<WorkoutOption, 'buildsBack' | 'week' | 'violations'>[] = [
    ...days.map((date) => {
      const by = reason('moved', { from: workout.date })
      return {
        kind:
          until !== undefined && taken.has(date)
            ? ('share' as const)
            : ('move' as const),
        changes: [{ from: workout, to: moved(workout, date, by) }],
        reason: by,
      }
    }),
    // Today's own options only move it later; only an easier day for Readiness changes today in place, through easierDay.
    ...others
      .filter(
        (other) =>
          !isToday &&
          other.kind !== 'goal-event' &&
          // Trading days with the same session changes nothing the Athlete does.
          sessionOf(other) !== sessionOf(workout)
      )
      .map((other) => ({
        kind: 'swap' as const,
        changes: [
          {
            from: workout,
            to: moved(
              workout,
              other.date,
              reason('swapped', { from: workout.date })
            ),
          },
          {
            from: other,
            to: moved(
              other,
              workout.date,
              reason('swapped', { from: other.date })
            ),
          },
        ],
        reason: reason('swapped', { from: workout.date, to: other.date }),
      })),
    ...[
      {
        kind: 'shorten' as const,
        to: noticeablyShortened(workout),
        reason: reason('shortened', { from: workout.minutes }),
      },
      {
        kind: 'ease' as const,
        to: eased(input, workout),
        reason: reason('eased', { from: workout.template }),
      },
    ].flatMap(({ kind, to, reason: by }) =>
      to === null || isToday
        ? []
        : [{ kind, changes: [{ from: workout, to }], reason: by }]
    ),
  ]
  const index = weeks.indexOf(week)
  return drafted.map((option) => {
    const after = withChanges(plan, option.changes)
    const buildsBack = buildBackGradually(input, plan, after)
    const made =
      buildsBack.length === 0
        ? after
        : withChanges(plan, [...option.changes, ...buildsBack])
    const changed = made.phases.flatMap((phase) => phase.weeks)[index] ?? week
    return {
      ...option,
      buildsBack,
      week: { trainingLoad: changed.trainingLoad, minutes: changed.minutes },
      violations: check(made),
    }
  })
}
