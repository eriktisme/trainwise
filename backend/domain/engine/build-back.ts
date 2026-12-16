import { countedLoad, doneOf } from './check'
import { BANDS, loadOf } from './intensity'
import type { PlanInput } from './inputs'
import {
  type EnduranceWorkout,
  type Reason,
  type ReasonCode,
  reason,
  type SeasonPlan,
  type Week,
  type Workout,
} from './plan'
import { ceilingAfter, historyLoads } from './plan-season'
import { EASY_LEAST_MINUTES } from './rules'
import { TEMPLATES } from './templates'

/** A Workout of a later Week, as it is and as building back gradually leaves it. */
export interface BuildBackChange {
  readonly from: Workout
  readonly to: Workout
}

const STEP_MINUTES = 5

// Why a session is as long as it is, which no longer holds once it is trimmed.
const LENGTH_CODES: ReadonlySet<ReasonCode> = new Set([
  'week-load',
  'long-capped',
  'intervals-grow',
  'work-capped',
  'hard-shortened',
])

const weeksOf = (plan: SeasonPlan): Week[] =>
  plan.phases.flatMap((phase) => phase.weeks)

const overEach = (input: PlanInput, weeks: readonly Week[]): boolean[] => {
  const loads = [...historyLoads(input)]
  return weeks.map((week) => {
    const over = countedLoad(week) > Math.max(ceilingAfter(loads), doneOf(week))
    loads.push(countedLoad(week))
    return over
  })
}

const marked = (reasons: readonly Reason[], ceiling: number): Reason[] => [
  ...reasons.filter(
    ({ code }) => !LENGTH_CODES.has(code) && code !== 'builds-back'
  ),
  reason('builds-back', { ceiling }),
]

// Five minutes off a steady session, never below the shortest easy one.
const trimmedSteady = (
  w: EnduranceWorkout,
  ceiling: number
): EnduranceWorkout | null => {
  if ('repeats' in w.main || w.minutes - STEP_MINUTES < EASY_LEAST_MINUTES)
    return null
  const minutes = w.minutes - STEP_MINUTES
  return {
    ...w,
    minutes,
    trainingLoad: Math.round(loadOf(minutes, BANDS[w.main.intensity].factor)),
    main: { ...w.main, minutes },
    reasons: marked(w.reasons, ceiling),
  }
}

/** A hard session at its Template's shortest intervals, which the engine never goes below; null when it is already there. */
export const atShortest = (w: EnduranceWorkout): EnduranceWorkout | null => {
  const { shape } = TEMPLATES[w.template]
  const { main, warmUp, coolDown } = w
  if (shape.kind !== 'intervals' || !('repeats' in main)) return null
  const repeats = Math.min(main.repeats, shape.repeats[0])
  const workMinutes = Math.min(main.work.minutes, shape.workMinutes[0])
  const recovery = repeats > 1 ? main.recovery : null
  const easyMinutes = (warmUp?.minutes ?? 0) + (coolDown?.minutes ?? 0)
  const recoveryMinutes = (repeats - 1) * (recovery?.minutes ?? 0)
  const minutes = easyMinutes + repeats * workMinutes + recoveryMinutes
  if (minutes >= w.minutes) return null
  return {
    ...w,
    minutes,
    trainingLoad: Math.round(
      loadOf(easyMinutes, BANDS.endurance.factor) +
        loadOf(repeats * workMinutes, BANDS[main.work.intensity].factor) +
        loadOf(recoveryMinutes, BANDS.recovery.factor)
    ),
    main: { repeats, work: { ...main.work, minutes: workMinutes }, recovery },
  }
}

// A Workout as the plan had it, whatever key a change gave it.
const sameAs = (a: Workout, b: Workout): boolean => {
  const { key: _a, ...left } = a as Workout & { key?: string }
  const { key: _b, ...right } = b as Workout & { key?: string }
  return JSON.stringify(left) === JSON.stringify(right)
}

const sizeOf = (w: Workout) => (w.kind === 'goal-event' ? 0 : w.trainingLoad)

// The earlier day first, then by Template, so a tie never depends on the order a Week holds its Workouts in.
const byDay = (a: Workout, b: Workout): number =>
  a.date !== b.date
    ? a.date < b.date
      ? -1
      : 1
    : a.kind === 'goal-event' || b.kind === 'goal-event'
      ? 0
      : a.template < b.template
        ? -1
        : a.template > b.template
          ? 1
          : 0

// One step down for the Week: the longest steady session first, as filling a Week trims.
const nextTrim = (
  workouts: readonly Workout[],
  trimmable: ReadonlySet<number>,
  ceiling: number
): { readonly index: number; readonly to: Workout } | null => {
  const endurance = workouts
    .flatMap((w, index) =>
      trimmable.has(index) &&
      (w.kind === 'easy' || w.kind === 'long' || w.kind === 'hard')
        ? [{ w, index }]
        : []
    )
    .toSorted((a, b) => byDay(a.w, b.w))
  const steady = endurance
    .flatMap(({ w, index }) => {
      const to = trimmedSteady(w, ceiling)
      return to === null ? [] : [{ index, to, minutes: w.minutes }]
    })
    .toSorted((a, b) => b.minutes - a.minutes)[0]
  if (steady !== undefined) return steady
  for (const { w, index } of endurance) {
    const to = atShortest(w)
    if (to !== null)
      return { index, to: { ...to, reasons: marked(w.reasons, ceiling) } }
  }
  return null
}

/**
 * When a change only takes load away, the Weeks after it may ramp faster
 * than the load limit allows from the lower base. This trims each such Week
 * back under its new ceiling, the longest steady sessions first, five minutes
 * at a time, then hard sessions to their Template's shortest, each marked
 * `builds-back`, so the load builds back gradually. A change that adds load
 * to any Week, or a Week already over before the change, gets nothing here,
 * so checking it is unchanged. Every Week from the change on is trimmed,
 * but only the Workouts the change left as they were, never one it set; a
 * Week that cannot fit without those is left over, so the change is refused.
 */
export const buildBackGradually = (
  input: PlanInput,
  before: SeasonPlan,
  after: SeasonPlan
): BuildBackChange[] => {
  const was = weeksOf(before)
  const now = weeksOf(after)
  const changed = now.flatMap((week, i) => (week === was[i] ? [] : [i]))
  if (
    was.length !== now.length ||
    changed.length === 0 ||
    now.some((week, i) => week.trainingLoad > (was[i]?.trainingLoad ?? 0))
  )
    return []
  const overBefore = overEach(input, was)
  const first = Math.min(...changed)
  const loads = [...historyLoads(input)]
  const trims: BuildBackChange[] = []
  now.forEach((week, i) => {
    const ceiling = Math.max(ceilingAfter(loads), doneOf(week))
    let load = countedLoad(week)
    if (i >= first && load > ceiling && overBefore[i] !== true) {
      const workouts = [...week.workouts]
      const left = was[i]?.workouts ?? []
      const trimmable = new Set(
        workouts.flatMap((w, index) =>
          left.some((each) => sameAs(each, w)) ? [index] : []
        )
      )
      let step = nextTrim(workouts, trimmable, ceiling)
      while (step !== null && load > ceiling) {
        load += sizeOf(step.to) - sizeOf(workouts[step.index] ?? step.to)
        workouts[step.index] = step.to
        step = nextTrim(workouts, trimmable, ceiling)
      }
      week.workouts.forEach((from, index) => {
        const to = workouts[index]
        if (to !== undefined && to !== from) trims.push({ from, to })
      })
    }
    loads.push(load)
  })
  return trims
}
