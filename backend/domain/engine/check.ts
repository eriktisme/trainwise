import { type Day, dayNumber, dayOf } from './days'
import type { Interruption, PlanInput } from './inputs'
import type { SeasonPlan, Week, Workout } from './plan'
import { ceilingAfter, historyLoads } from './plan-season'
import {
  EASY_MOST_MINUTES,
  isMedical,
  RESTRICTED_MOST_MINUTES,
  restartDays,
} from './rules'

/** Which rule a changed Season Plan breaks. */
export type ViolationCode =
  | 'load-limit'
  | 'hours'
  | 'hard-days-together'
  | 'interruption'
  | 'restriction'
  | 'easy-restart'

/** A rule broken on a day, or for a load or hours rule, in the Week starting that day. */
export interface Violation {
  readonly code: ViolationCode
  readonly date: Day
}

const weeksOf = (plan: SeasonPlan): Week[] =>
  plan.phases.flatMap((phase) => phase.weeks)

const doneOf = (week: Week): number =>
  Number(
    week.reasons.find((each) => each.code === 'already-done')?.params
      .trainingLoad ?? 0
  )

const loadViolations = (input: PlanInput, weeks: readonly Week[]) => {
  const loads = [...historyLoads(input)]
  const found: Violation[] = []
  for (const week of weeks) {
    const most = Math.max(ceilingAfter(loads), doneOf(week))
    if (week.trainingLoad > most)
      found.push({ code: 'load-limit', date: week.startsOn })
    if (week.minutes > input.availability.hoursPerWeek * 60)
      found.push({ code: 'hours', date: week.startsOn })
    loads.push(week.trainingLoad)
  }
  return found
}

const hardDayViolations = (workouts: readonly Workout[]): Violation[] => {
  const daysOf = (kind: Workout['kind']) =>
    new Set(
      workouts.filter((w) => w.kind === kind).map((w) => dayNumber(w.date))
    )
  const hard = daysOf('hard')
  const long = daysOf('long')
  const events = daysOf('goal-event')
  // A Goal Event is a hard day too, and no hard session follows a long one.
  return [...hard]
    .filter(
      (n) =>
        hard.has(n - 1) ||
        events.has(n - 1) ||
        events.has(n + 1) ||
        long.has(n - 1)
    )
    .map((n) => ({ code: 'hard-days-together', date: dayOf(n) }))
}

const covers = (each: Interruption, date: Day) =>
  each.startsOn <= date && (each.endsOn === null || date <= each.endsOn)

const stopsTraining = (each: Interruption) =>
  each.endsOn === null ||
  each.restriction === null ||
  each.restriction === 'no-training'

const interruptionViolation = (
  input: PlanInput,
  workout: Workout
): Violation | null => {
  const covering = input.interruptions.filter((each) =>
    covers(each, workout.date)
  )
  if (covering.length === 0) return null
  const { date } = workout
  if (workout.kind === 'goal-event' || covering.some(stopsTraining))
    return { code: 'interruption', date }
  const short = covering.some((each) => each.restriction !== 'easy-only')
  const allowed =
    workout.kind === 'easy' &&
    workout.minutes <=
      (short ? RESTRICTED_MOST_MINUTES : EASY_MOST_MINUTES[workout.sport]) &&
    (!short || workout.sport === 'cycling')
  return allowed ? null : { code: 'restriction', date }
}

const restartViolation = (
  input: PlanInput,
  workout: Workout
): Violation | null => {
  const n = dayNumber(workout.date)
  for (const each of input.interruptions) {
    if (each.endsOn === null) continue
    const end = dayNumber(each.endsOn)
    const days = restartDays(each, end - dayNumber(each.startsOn) + 1)
    if (n <= end || n > end + days) continue
    if (
      workout.kind === 'hard' ||
      (isMedical(each) &&
        (workout.kind === 'long' || workout.kind === 'strength'))
    )
      return { code: 'easy-restart', date: workout.date }
  }
  return null
}

/** Every rule the plan breaks: load limits, hard days apart, Interruptions and their Restrictions. */
export const checkPlan = (input: PlanInput, plan: SeasonPlan): Violation[] => {
  const weeks = weeksOf(plan)
  const workouts = weeks.flatMap((week) => week.workouts)
  return [
    ...loadViolations(input, weeks),
    ...hardDayViolations(workouts),
    ...workouts.flatMap((workout) =>
      [
        interruptionViolation(input, workout),
        restartViolation(input, workout),
      ].filter((each) => each !== null)
    ),
  ]
}

const keyOf = ({ code, date }: Violation) => `${code}/${date}`

// What a load or hours rule measures in a Week, so a Week already over it may not grow.
const measured = (plan: SeasonPlan, { code, date }: Violation) => {
  const week = weeksOf(plan).find((each) => each.startsOn === date)
  if (week === undefined) return 0
  return code === 'hours' ? week.minutes : week.trainingLoad
}

/**
 * The rules a change to the plan breaks that the plan did not already break,
 * and any Week already over its load limit or hours that the change makes
 * heavier, so a Version made by an older engine never blocks every change to it.
 */
export const checkChange = (
  input: PlanInput,
  before: SeasonPlan,
  after: SeasonPlan
): Violation[] => {
  const known = new Set(checkPlan(input, before).map(keyOf))
  const found = new Map(
    checkPlan(input, after).map((each) => [keyOf(each), each])
  )
  return [...found.values()].filter(
    (each) =>
      !known.has(keyOf(each)) ||
      ((each.code === 'load-limit' || each.code === 'hours') &&
        measured(after, each) > measured(before, each))
  )
}
