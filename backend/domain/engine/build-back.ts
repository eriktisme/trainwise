import { countedLoad, doneOf, overlongRuns, runsDone, runsIn } from './check'
import { dayNumber } from './days'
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
import { longestRunBefore, mostRunMinutes, type RunOn } from './run-length'
import { atShortest } from './shortest'
import { returnCaps } from './time-off-return'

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
  'run-capped',
  'intervals-grow',
  'work-capped',
  'hard-shortened',
])

const weeksOf = (plan: SeasonPlan): Week[] =>
  plan.phases.flatMap((phase) => phase.weeks)

const overEach = (input: PlanInput, weeks: readonly Week[]): boolean[] => {
  const loads = [...historyLoads(input)]
  const capOf = returnCaps(input, loads.slice())
  return weeks.map((week) => {
    const over =
      countedLoad(week) >
      Math.max(ceilingAfter(loads), doneOf(week), capOf(week, loads)?.cap ?? 0)
    loads.push(countedLoad(week))
    return over
  })
}

const marked = (reasons: readonly Reason[], by: Reason): Reason[] => [
  ...reasons.filter(({ code }) => !LENGTH_CODES.has(code) && code !== by.code),
  by,
]

// A steady session at this many minutes.
const steadyAt = (
  w: EnduranceWorkout,
  minutes: number,
  by: Reason
): EnduranceWorkout | null =>
  'repeats' in w.main
    ? null
    : {
        ...w,
        minutes,
        trainingLoad: Math.round(
          loadOf(minutes, BANDS[w.main.intensity].factor)
        ),
        main: { ...w.main, minutes },
        reasons: marked(w.reasons, by),
      }

// Five minutes off a steady session, never below the shortest easy one.
const trimmedSteady = (
  w: EnduranceWorkout,
  ceiling: number
): EnduranceWorkout | null =>
  w.minutes - STEP_MINUTES < EASY_LEAST_MINUTES
    ? null
    : steadyAt(w, w.minutes - STEP_MINUTES, reason('builds-back', { ceiling }))

// A Workout as the plan had it, whatever key a change gave it.
const sameAs = (a: Workout, b: Workout): boolean => {
  if (a === b) return true
  if (a.date !== b.date || a.kind !== b.kind) return false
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
      return {
        index,
        to: {
          ...to,
          reasons: marked(w.reasons, reason('builds-back', { ceiling })),
        },
      }
  }
  return null
}

// A run at the most it may take after those before it; null for one already within that.
const heldRun = (runs: readonly RunOn[], w: Workout): Workout | null => {
  if (
    (w.kind !== 'easy' && w.kind !== 'long' && w.kind !== 'hard') ||
    w.sport !== 'running'
  )
    return null
  const longest = longestRunBefore(runs, dayNumber(w.date))
  const most = mostRunMinutes(longest)
  if (w.minutes <= most) return null
  const by = reason('run-capped', { most, longest })
  if (w.kind !== 'hard') return steadyAt(w, most, by)
  const to = atShortest(w)
  return to === null ? null : { ...to, reasons: marked(w.reasons, by) }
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
 *
 * Any change can also leave a later run more than 10% longer than the
 * longest of the 30 days before it. Those are shortened in the same way,
 * each marked `run-capped`, unless they were already too long. A run the
 * change itself set is shortened too only when it is in `drafted`, for a
 * change TrainWise drafted rather than one the Athlete chose.
 */
export const buildBackGradually = (
  input: PlanInput,
  before: SeasonPlan,
  after: SeasonPlan,
  drafted: ReadonlySet<Workout> = new Set()
): BuildBackChange[] => {
  const was = weeksOf(before)
  const now = weeksOf(after)
  const changed = now.flatMap((week, i) => (week === was[i] ? [] : [i]))
  if (was.length !== now.length || changed.length === 0) return []
  const addsLoad = now.some(
    (week, i) => week.trainingLoad > (was[i]?.trainingLoad ?? 0)
  )
  const overBefore = overEach(input, was)
  const allBefore = was.flatMap((week) => week.workouts)
  const tooLongBefore = new Set(overlongRuns(input, allBefore))
  const first = Math.min(...changed)
  const loads = [...historyLoads(input)]
  const capOf = returnCaps(input, loads.slice())
  const runs = runsDone(input)
  const trims: BuildBackChange[] = []
  now.forEach((week, i) => {
    const ceiling = Math.max(
      ceilingAfter(loads),
      doneOf(week),
      capOf(week, loads)?.cap ?? 0
    )
    let load = countedLoad(week)
    const workouts = [...week.workouts]
    if (i >= first) {
      const left = was[i]?.workouts ?? []
      // Each Workout the change left as it was, by the one the plan had.
      const kept = new Map(
        workouts.flatMap((w, index) => {
          const same = left.find((each) => sameAs(each, w))
          return same === undefined ? [] : [[index, same] as const]
        })
      )
      const trimmable = new Set(kept.keys())
      let step =
        addsLoad || overBefore[i] === true || load <= ceiling
          ? null
          : nextTrim(workouts, trimmable, ceiling)
      while (step !== null && load > ceiling) {
        load += sizeOf(step.to) - sizeOf(workouts[step.index] ?? step.to)
        workouts[step.index] = step.to
        step = nextTrim(workouts, trimmable, ceiling)
      }
      const mayShorten = [...workouts.keys()]
        .filter(
          (index) =>
            kept.has(index) || drafted.has(week.workouts[index] as Workout)
        )
        .toSorted((a, b) =>
          byDay(workouts[a] as Workout, workouts[b] as Workout)
        )
      for (const index of runs === null ? [] : mayShorten) {
        const w = workouts[index] as Workout
        const same = kept.get(index)
        if (same !== undefined && tooLongBefore.has(same)) continue
        const to = heldRun([...(runs ?? []), ...runsIn(workouts)], w)
        if (to === null) continue
        load += sizeOf(to) - sizeOf(w)
        workouts[index] = to
      }
      week.workouts.forEach((from, index) => {
        const to = workouts[index]
        if (to !== undefined && to !== from) trims.push({ from, to })
      })
    }
    runs?.push(...runsIn(workouts))
    loads.push(load)
  })
  return trims
}
