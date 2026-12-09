import { changeChecker, type Violation } from './check'
import { type Day, dayNumber, dayOf } from './days'
import { exercisesFor } from './exercises'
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

/** How a Workout Option changes a Workout. */
export type OptionKind = 'move' | 'swap' | 'shorten' | 'ease'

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
  /** Why it would be made, for the Proposal choosing it drafts. */
  readonly reason: Reason
  /** The Week's Training Load and minutes once it is made. */
  readonly week: { readonly trainingLoad: number; readonly minutes: number }
  /** The rules it would break; empty when it is offered. */
  readonly violations: readonly Violation[]
}

/** An easy or long session keeps this share of its minutes when shortened. */
export const SHORTENED_SHARE = 2 / 3

// Why a Workout is on its day, which no longer holds once it moves.
const DAY_CODES: ReadonlySet<ReasonCode> = new Set([
  'preferred-day',
  'double-day',
  'long-day',
  'hard-days-apart',
  'strength-on-hard-day',
  'strength-away-from-key-days',
  'around-goal-event',
  'easy-restart',
])

// Why a Workout is as long as it is, which no longer holds once it is shortened.
const LENGTH_CODES: ReadonlySet<ReasonCode> = new Set([
  'week-load',
  'long-capped',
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

const without = (
  reasons: readonly Reason[],
  codes: ReadonlySet<ReasonCode>
): Reason[] => reasons.filter(({ code }) => !codes.has(code))

const round5 = (minutes: number): number => Math.round(minutes / 5) * 5

const moved = (workout: Workout, date: Day, by: Reason): Workout => ({
  ...workout,
  date,
  reasons: [...without(workout.reasons, DAY_CODES), by],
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

// The template's shortest intervals, which the engine itself never goes below.
const shortenedIntervals = (
  workout: EnduranceWorkout
): EnduranceWorkout | null => {
  const { shape } = TEMPLATES[workout.template]
  const { main, warmUp, coolDown } = workout
  if (shape.kind !== 'intervals' || !('repeats' in main)) return null
  const repeats = Math.min(main.repeats, shape.repeats[0])
  const workMinutes = Math.min(main.work.minutes, shape.workMinutes[0])
  const recovery = repeats > 1 ? main.recovery : null
  const easyMinutes = (warmUp?.minutes ?? 0) + (coolDown?.minutes ?? 0)
  const recoveryMinutes = (repeats - 1) * (recovery?.minutes ?? 0)
  const minutes = easyMinutes + repeats * workMinutes + recoveryMinutes
  if (minutes >= workout.minutes) return null
  return {
    ...workout,
    minutes,
    trainingLoad: Math.round(
      loadOf(easyMinutes, BANDS.endurance.factor) +
        loadOf(repeats * workMinutes, BANDS[main.work.intensity].factor) +
        loadOf(recoveryMinutes, BANDS.recovery.factor)
    ),
    main: {
      repeats,
      work: { ...main.work, minutes: workMinutes },
      recovery,
    },
    reasons: [
      ...without(workout.reasons, LENGTH_CODES),
      reason('shortened', { from: workout.minutes }),
    ],
  }
}

const shortened = (workout: Workout): Workout | null => {
  if (workout.kind === 'goal-event' || workout.kind === 'strength') return null
  return 'repeats' in workout.main
    ? shortenedIntervals(workout)
    : shortenedSteady(workout, workout.main)
}

const EASY_TEMPLATE: Readonly<Record<EnduranceSport, TemplateName>> = {
  running: 'easy-run',
  cycling: 'endurance-ride',
}

// A hard session as an easy one of the same Sport, no longer than an easy session may be.
const easedHard = (input: PlanInput, workout: EnduranceWorkout): Workout => {
  const { sport } = workout
  const minutes = Math.max(
    EASY_LEAST_MINUTES,
    Math.min(round5(workout.minutes), EASY_MOST_MINUTES[sport])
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

const eased = (input: PlanInput, workout: Workout): Workout | null => {
  if (workout.kind === 'hard') return easedHard(input, workout)
  if (workout.kind !== 'strength' || workout.template !== 'strength-endurance')
    return null
  const { shape } = TEMPLATES['strength-maintenance']
  return {
    ...workout,
    template: 'strength-maintenance',
    minutes: shape.minutes,
    trainingLoad: Math.round(loadOf(shape.minutes, STRENGTH_FACTOR)),
    exercises: exercisesFor(shape.exercises, input.strengthHistory ?? []),
    reasons: [...workout.reasons, reason('eased', { from: workout.template })],
  }
}

const sizeOf = (w: Workout) =>
  w.kind === 'goal-event'
    ? { load: 0, minutes: 0 }
    : { load: w.trainingLoad, minutes: w.minutes }

// The plan with each change made in its Week, the Week's totals moved by what it lost and gained.
const withChanges = (
  plan: SeasonPlan,
  week: Week,
  changes: readonly OptionChange[]
): { plan: SeasonPlan; week: Week } => {
  const byFrom = new Map(changes.map(({ from, to }) => [from, to]))
  const delta = changes.reduce(
    (total, { from, to }) => ({
      load: total.load + sizeOf(to).load - sizeOf(from).load,
      minutes: total.minutes + sizeOf(to).minutes - sizeOf(from).minutes,
    }),
    { load: 0, minutes: 0 }
  )
  const changed: Week = {
    ...week,
    workouts: week.workouts
      .map((w) => byFrom.get(w) ?? w)
      .toSorted((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
    trainingLoad: week.trainingLoad + delta.load,
    minutes: week.minutes + delta.minutes,
  }
  return {
    week: changed,
    plan: {
      ...plan,
      phases: plan.phases.map((phase) => ({
        ...phase,
        weeks: phase.weeks.map((each) => (each === week ? changed : each)),
      })),
    },
  }
}

/**
 * Every way to change one Workout by hand, each checked by `checkChange`
 * under the Athlete's inputs: moved to another day of its Week, its days
 * swapped with another Workout's, shortened, or made easier. Only days after
 * `today` change, since today's Workout may already be done; a Goal Event
 * and a Workout on a day begun have none. One that breaks a rule carries
 * the rules it breaks, so the Athlete can see why it is left out.
 */
export const optionsFor = (
  input: PlanInput,
  plan: SeasonPlan,
  workout: Workout,
  today: Day
): WorkoutOption[] => {
  const week = plan.phases
    .flatMap((phase) => phase.weeks)
    .find((each) => each.workouts.includes(workout))
  if (week === undefined || workout.kind === 'goal-event') return []
  const open = (date: Day) => date > today && date >= plan.startsOn
  if (!open(workout.date)) return []
  const monday = dayNumber(week.startsOn)
  const days = Array.from({ length: 7 }, (_, i) => dayOf(monday + i)).filter(
    (date) => open(date) && date !== workout.date
  )
  const drafted: Omit<WorkoutOption, 'week' | 'violations'>[] = [
    ...days.map((date) => {
      const by = reason('moved', { from: workout.date })
      return {
        kind: 'move' as const,
        changes: [{ from: workout, to: moved(workout, date, by) }],
        reason: by,
      }
    }),
    ...week.workouts
      .filter(
        (other) => other.kind !== 'goal-event' && days.includes(other.date)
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
        to: shortened(workout),
        reason: reason('shortened', { from: workout.minutes }),
      },
      {
        kind: 'ease' as const,
        to: eased(input, workout),
        reason: reason('eased', { from: workout.template }),
      },
    ].flatMap(({ kind, to, reason: by }) =>
      to === null
        ? []
        : [{ kind, changes: [{ from: workout, to }], reason: by }]
    ),
  ]
  const check = changeChecker(input, plan)
  return drafted.map((option) => {
    const after = withChanges(plan, week, option.changes)
    return {
      ...option,
      week: {
        trainingLoad: after.week.trainingLoad,
        minutes: after.week.minutes,
      },
      violations: check(after.plan),
    }
  })
}
