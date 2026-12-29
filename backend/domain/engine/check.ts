import {
  type Day,
  dayNumber,
  dayOf,
  mondayOf,
  WEEKDAYS,
  weekdayIndex,
} from './days'
import type { Interruption, PlanInput } from './inputs'
import { exercisesOf } from './exercises'
import {
  reason,
  type SeasonPlan,
  type StrengthWorkout,
  type Week,
  type Workout,
} from './plan'
import { racesThrough, withPain } from './pain'
import { longestRunBefore, mostRunMinutes, type RunOn } from './run-length'
import { atShortest } from './shortest'
import { ceilingAfter, historyLoads, isLoading } from './plan-season'
import {
  EASY_MOST_MINUTES,
  FLOOR_LOAD,
  isMedical,
  RAMP_WINDOW_WEEKS,
  RECOVERY_WEEK_EVERY,
  RESTRICTED_MOST_MINUTES,
  restartDays,
  stillTrains,
} from './rules'
import { easyDaysAfter, returnCaps } from './time-off-return'

/** Which rule a changed Season Plan breaks. */
export type ViolationCode =
  | 'load-limit'
  | 'run-length'
  | 'hours'
  | 'hard-days-together'
  | 'interruption'
  | 'restriction'
  | 'easy-restart'
  | 'rest-day'
  | 'too-many-on-day'
  | 'no-gym'

/** A rule broken on a day, or for a load or hours rule, in the Week starting that day; one for each Workout that breaks it. */
export interface Violation {
  readonly code: ViolationCode
  readonly date: Day
}

const weeksOf = (plan: SeasonPlan): Week[] =>
  plan.phases.flatMap((phase) => phase.weeks)

/** What the Athlete already did in a Week the plan started after its Monday. */
export const doneOf = (week: Week): number =>
  Number(
    week.reasons.find((each) => each.code === 'already-done')?.params
      .trainingLoad ?? 0
  )

/**
 * The Training Load the load limit counts in a Week: its Workouts' and what
 * the Athlete already did in it. Summed from the Workouts, since an engine
 * before 1.25.0 counted what was done in the Week's own Training Load too.
 * Mobility is left out, as planning leaves it out of the Week's own.
 */
export const countedLoad = (week: Week): number =>
  week.workouts.reduce(
    (sum, w) =>
      w.kind === 'goal-event' || w.kind === 'mobility'
        ? sum
        : sum + w.trainingLoad,
    doneOf(week)
  )

/** The most Training Load a Week's Workouts may hold under the load limit it was planned with, after what was already done in it. */
export const loadLimitOf = (week: Week): number =>
  Math.max(week.ceiling - doneOf(week), 0)

const loadViolations = (input: PlanInput, weeks: readonly Week[]) => {
  const loads = [...historyLoads(input)]
  const capOf = returnCaps(input, loads.slice())
  const found: Violation[] = []
  for (const week of weeks) {
    const most = Math.max(
      ceilingAfter(loads),
      doneOf(week),
      capOf(week, loads)?.cap ?? 0
    )
    if (countedLoad(week) > most)
      found.push({ code: 'load-limit', date: week.startsOn })
    if (week.minutes > input.availability.hoursPerWeek * 60)
      found.push({ code: 'hours', date: week.startsOn })
    loads.push(countedLoad(week))
  }
  return found
}

/** The runs among these Workouts, by day, as the limit on one run counts them. */
export const runsIn = (workouts: readonly Workout[]): RunOn[] =>
  workouts.flatMap((w) =>
    w.kind !== 'goal-event' && w.sport === 'running'
      ? [{ n: dayNumber(w.date), minutes: w.minutes }]
      : []
  )

/** Every run done before the plan, by day; null for an input that does not know them. */
export const runsDone = (input: PlanInput): RunOn[] | null =>
  input.recentRuns?.map(({ on, minutes }) => ({ n: dayNumber(on), minutes })) ??
  null

/** The runs more than 10% longer than the longest of the 30 days before them. A hard one at its Template's shortest is not, since the engine never drops a hard session for it. */
export const overlongRuns = (
  input: PlanInput,
  workouts: readonly Workout[]
): Workout[] => {
  const done = runsDone(input)
  if (done === null) return []
  const runs = [...done, ...runsIn(workouts)]
  return workouts.filter(
    (w) =>
      (w.kind === 'easy' || w.kind === 'long' || w.kind === 'hard') &&
      w.sport === 'running' &&
      w.minutes > mostRunMinutes(longestRunBefore(runs, dayNumber(w.date))) &&
      // Last, since it lays the session out again.
      (w.kind !== 'hard' || atShortest(w) !== null)
  )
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
  return workouts
    .filter((w) => w.kind === 'hard')
    .map((w) => dayNumber(w.date))
    .filter(
      (n) =>
        hard.has(n - 1) ||
        events.has(n - 1) ||
        events.has(n + 1) ||
        long.has(n - 1)
    )
    .map((n) => ({ code: 'hard-days-together', date: dayOf(n) }))
}

// One an engine before 1.3.0 planned holds its exercises as text, and every one of those lifted weights.
const needsGym = (workout: StrengthWorkout): boolean =>
  exercisesOf(workout)?.some((each) => each.weight !== null) ?? true

// Training only on the days the Athlete trains, twice only on their double days, and weights only with a gym.
const availabilityViolations = (
  input: PlanInput,
  workouts: readonly Workout[]
): Violation[] => {
  const { preferredDays, doubleDays, gymAccess } = input.availability
  const found: Violation[] = []
  const perDay = new Map<Day, number>()
  for (const workout of workouts) {
    if (workout.kind === 'goal-event') continue
    const { date } = workout
    const weekday = WEEKDAYS[weekdayIndex(dayNumber(date))]
    if (!preferredDays.some(({ day }) => day === weekday))
      found.push({ code: 'rest-day', date })
    if (workout.kind === 'strength' && !gymAccess && needsGym(workout))
      found.push({ code: 'no-gym', date })
    // Mobility follows another session or fills a rest day, and takes no session of the day's own.
    if (workout.kind === 'mobility') continue
    const count = (perDay.get(date) ?? 0) + 1
    perDay.set(date, count)
    // A Restriction keeps even a double day to one session.
    const double =
      weekday !== undefined &&
      doubleDays.includes(weekday) &&
      !input.interruptions.some(
        (each) => covers(each, date) && each.type !== 'gear'
      )
    if (count > (double ? 2 : 1)) found.push({ code: 'too-many-on-day', date })
  }
  return found
}

const covers = (each: Interruption, date: Day) =>
  each.startsOn <= date && (each.endsOn === null || date <= each.endsOn)

const stopsTraining = (each: Interruption) =>
  each.endsOn === null ||
  (each.restriction === null && !stillTrains(each)) ||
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
  if (workout.kind === 'goal-event')
    return racesThrough(covering) ? null : { code: 'interruption', date }
  if (covering.some(stopsTraining)) return { code: 'interruption', date }
  if (
    (workout.kind === 'easy' ||
      workout.kind === 'long' ||
      workout.kind === 'hard') &&
    covering.some(
      (each) =>
        stillTrains(each) && !each.stillPossible?.includes(workout.sport)
    )
  )
    return { code: 'interruption', date }
  const restricted = covering.filter((each) => each.restriction !== null)
  if (restricted.length === 0) return null
  const short = restricted.some((each) => each.restriction !== 'easy-only')
  if (workout.kind === 'mobility')
    return short ? { code: 'restriction', date } : null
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
    const length = end - dayNumber(each.startsOn) + 1
    if (n <= end || n > end + easyDaysAfter(each, length)) continue
    if (
      workout.kind === 'hard' ||
      (isMedical(each) &&
        n <= end + restartDays(each, length) &&
        (workout.kind === 'long' || workout.kind === 'strength'))
    )
      return { code: 'easy-restart', date: workout.date }
  }
  return null
}

/** Every rule the plan breaks: load limits, runs growing too fast, hard days apart, Availability, Interruptions and their Restrictions. */
export const checkPlan = (raw: PlanInput, plan: SeasonPlan): Violation[] => {
  const input = withPain(raw)
  const weeks = weeksOf(plan)
  const workouts = weeks.flatMap((week) => week.workouts)
  return [
    ...loadViolations(input, weeks),
    ...overlongRuns(input, workouts).map(({ date }) => ({
      code: 'run-length' as const,
      date,
    })),
    ...hardDayViolations(workouts),
    ...availabilityViolations(input, workouts),
    ...workouts.flatMap((workout) =>
      [
        interruptionViolation(input, workout),
        restartViolation(input, workout),
      ].filter((each) => each !== null)
    ),
  ]
}

// A run too long already may move to another day, so those count over the whole plan.
const keyOf = ({ code, date }: Violation) =>
  code === 'run-length' ? code : `${code}/${date}`

// What a load or hours rule measures in a Week, so a Week already over it may not grow.
const measured = (plan: SeasonPlan, { code, date }: Violation) => {
  const week = weeksOf(plan).find((each) => each.startsOn === date)
  if (week === undefined) return 0
  return code === 'hours' ? week.minutes : countedLoad(week)
}

const countsOf = (violations: readonly Violation[]) => {
  const counts = new Map<string, number>()
  for (const each of violations)
    counts.set(keyOf(each), (counts.get(keyOf(each)) ?? 0) + 1)
  return counts
}

/**
 * The rules a change to the plan breaks that the plan did not already break,
 * counted per Workout, so a second one breaking a rule on a day that already
 * broke it counts, and any Week already over its load limit or hours that
 * the change makes heavier, so a Version made by an older engine never
 * blocks every change to it.
 */
export const checkChange = (
  input: PlanInput,
  before: SeasonPlan,
  after: SeasonPlan
): Violation[] => changeChecker(input, before)(after)

/** `checkChange` against one plan for many changes, which checks that plan once. */
export const changeChecker = (input: PlanInput, before: SeasonPlan) => {
  const broken = checkPlan(input, before)
  const known = countsOf(broken)
  const knownOn = new Set(broken.map(({ code, date }) => `${code}/${date}`))
  return (after: SeasonPlan): Violation[] => {
    const found = checkPlan(input, after)
    const counts = countsOf(found)
    const flagged = new Map<string, Violation>()
    for (const each of found) {
      const key = keyOf(each)
      if (
        (counts.get(key) ?? 0) > (known.get(key) ?? 0) ||
        ((each.code === 'load-limit' || each.code === 'hours') &&
          measured(after, each) > measured(before, each))
      ) {
        // Of the runs too long, the day named is one the change made so.
        const first = flagged.get(key)
        if (first === undefined || knownOn.has(`${first.code}/${first.date}`))
          flagged.set(key, each)
      }
    }
    return [...flagged.values()]
  }
}

/** A rule a plan drafted on an earlier day may break once it is approved. */
export type WaitedRule = ViolationCode | 'recovery-week' | 'taper'

// The plan from the input's first day on, with what was done earlier in that day's Week, as a plan drafted that day holds it.
const goingOn = (input: PlanInput, plan: SeasonPlan): SeasonPlan => {
  const monday = dayOf(mondayOf(dayNumber(input.startsOn)))
  const done = Math.round(
    input.recentActivities
      .filter(({ on }) => monday <= on && on < input.startsOn)
      .reduce((sum, { trainingLoad }) => sum + trainingLoad, 0)
  )
  const left = (week: Week): Week => {
    const workouts = week.workouts.filter(({ date }) => date >= input.startsOn)
    return {
      ...week,
      workouts,
      minutes: workouts.reduce(
        (sum, w) => sum + (w.kind === 'goal-event' ? 0 : w.minutes),
        0
      ),
      reasons: [
        ...week.reasons.filter(({ code }) => code !== 'already-done'),
        reason('already-done', { trainingLoad: done }),
      ],
    }
  }
  return {
    ...plan,
    startsOn: input.startsOn,
    phases: plan.phases.map((phase) => ({
      ...phase,
      weeks: phase.weeks
        .filter((week) => week.startsOn >= monday)
        .map((week) => (week.startsOn === monday ? left(week) : week)),
    })),
  }
}

// Whether the loading Weeks lived and those next run on past the Week that should be lighter.
const skipsRecovery = (input: PlanInput, plan: SeasonPlan): boolean => {
  const next = weeksOf(plan).findIndex((week) => !isLoading(week))
  return (
    next > 0 &&
    Math.min(input.loadingWeeksBefore ?? 0, RECOVERY_WEEK_EVERY - 1) + next >=
      RECOVERY_WEEK_EVERY
  )
}

// The taper Weeks from a day on that aim over their share of the loading Weeks the plan holds before them.
const heavyTapers = (plan: SeasonPlan, from: Day): Day[] =>
  plan.phases.flatMap(({ kind, weeks }, index) => {
    const loads = plan.phases
      .slice(0, index)
      .flatMap((phase) => phase.weeks)
      // One the plan starts in the middle of holds only what was left of it.
      .filter(
        (week) => week.kind === 'loading' && week.startsOn >= plan.startsOn
      )
      .slice(-RAMP_WINDOW_WEEKS)
      .map((week) => week.trainingLoad)
    if (kind !== 'taper' || loads.length === 0) return []
    const level = Math.max(...loads, FLOOR_LOAD)
    return weeks.flatMap((week) => {
      const share = week.reasons.find(({ code }) => code === 'taper')?.params
        .share
      return dayNumber(week.startsOn) + 6 >= dayNumber(from) &&
        typeof share === 'number' &&
        week.target > Math.floor(level * share) + 1
        ? [week.startsOn]
        : []
    })
  })

/**
 * The rules a Draft breaks from the input's first day on because it waited:
 * it was sized for the training it planned meanwhile, not the training the
 * Athlete did. `kept` is the Draft with the days they lived put back, and
 * `fresh` a plan drafted now; a rule that one breaks too is no reason to
 * prefer it.
 */
export const brokenByWaiting = (
  input: PlanInput,
  drafted: SeasonPlan,
  kept: SeasonPlan,
  fresh: SeasonPlan
): WaitedRule[] => {
  const now = goingOn(input, kept)
  const again = goingOn(input, fresh)
  // Day by day, unlike a change to a plan, since a run too long today never excuses one later.
  const known = new Set(
    checkPlan(input, again).map(({ code, date }) => `${code}/${date}`)
  )
  const before = new Set(heavyTapers(drafted, input.startsOn))
  return [
    ...checkPlan(input, now)
      .filter(
        (each) =>
          !known.has(`${each.code}/${each.date}`) ||
          ((each.code === 'load-limit' || each.code === 'hours') &&
            measured(now, each) > measured(again, each))
      )
      .map(({ code }) => code),
    ...(skipsRecovery(input, now) && !skipsRecovery(input, again)
      ? (['recovery-week'] as const)
      : []),
    ...(heavyTapers(kept, input.startsOn).some((week) => !before.has(week))
      ? (['taper'] as const)
      : []),
  ]
}
