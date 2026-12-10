import { buildBackGradually } from './build-back'
import { changeChecker } from './check'
import type { PlanInput } from './inputs'
import {
  eased,
  moved,
  type OptionChange,
  shortened,
  withChanges,
} from './options'
import {
  type Reason,
  type ReasonCode,
  reason,
  type SeasonPlan,
  type Workout,
} from './plan'
import type { Readiness } from './readiness'

/** Today made easier for Readiness: the changes, the trims that build back after them, and why. */
export interface EasierDay {
  readonly changes: readonly OptionChange[]
  readonly buildsBack: readonly OptionChange[]
  /** `readiness` with its judgement, Readiness's own reasons, then an `easier-day` for each Workout of today it changes. */
  readonly reasons: readonly Reason[]
}

// The option codes a changed Workout carries, marked so the app never says the Athlete chose it.
const OPTION_CODES: ReadonlySet<ReasonCode> = new Set([
  'eased',
  'shortened',
  'swapped',
])

const forReadiness = (from: Workout, to: Workout): Workout => ({
  ...to,
  reasons: to.reasons.map((each) =>
    from.reasons.includes(each) || !OPTION_CODES.has(each.code)
      ? each
      : { ...each, params: { ...each.params, for: 'readiness' } }
  ),
})

const minutesOf = (w: Workout) => (w.kind === 'goal-event' ? 0 : w.minutes)

interface Candidate {
  readonly changes: readonly OptionChange[]
  readonly reason: Reason
}

/**
 * Today's hard and long Workouts made easier when Readiness says to go
 * easier or easy only, each by the first of these that breaks no rule:
 * made easier, shortened, or swapped with the nearest later easy Workout
 * of its Week. Under easy only, a hard session shortened stays hard, so it
 * is never offered. Null on a ready day, with nothing hard or long today,
 * or when no way breaks no rule; Readiness never adds load.
 */
export const easierDay = (
  input: PlanInput,
  plan: SeasonPlan,
  readiness: Readiness
): EasierDay | null => {
  const { judgement, day: today } = readiness
  if (judgement !== 'go-easier' && judgement !== 'easy-only') return null
  if (today < plan.startsOn) return null
  const week = plan.phases
    .flatMap((phase) => phase.weeks)
    .find((each) => each.workouts.some(({ date }) => date === today))
  if (week === undefined) return null
  const check = changeChecker(input, plan)
  const made = (changes: readonly OptionChange[]) => {
    const after = withChanges(plan, changes)
    const buildsBack = buildBackGradually(input, plan, after)
    const whole =
      buildsBack.length === 0
        ? after
        : withChanges(plan, [...changes, ...buildsBack])
    return check(whole).length === 0 ? buildsBack : null
  }
  const chosen: Candidate[] = []
  let buildsBack: readonly OptionChange[] = []
  const used = new Set<Workout>()
  for (const workout of week.workouts) {
    if (
      workout.date !== today ||
      (workout.kind !== 'hard' && workout.kind !== 'long')
    )
      continue
    const said = { sport: workout.sport, kind: workout.kind }
    const easier = eased(input, workout)
    const shorter = shortened(workout)
    const candidates: Candidate[] = [
      ...(easier === null
        ? []
        : [
            {
              changes: [{ from: workout, to: forReadiness(workout, easier) }],
              reason: reason('easier-day', {
                change: 'eased',
                ...said,
                minutes: minutesOf(easier),
              }),
            },
          ]),
      ...(shorter === null ||
      (judgement === 'easy-only' && shorter.kind === 'hard')
        ? []
        : [
            {
              changes: [{ from: workout, to: forReadiness(workout, shorter) }],
              reason: reason('easier-day', {
                change: 'shortened',
                ...said,
                from: workout.minutes,
                minutes: minutesOf(shorter),
              }),
            },
          ]),
      ...week.workouts
        .filter(
          (other) =>
            other.kind === 'easy' && other.date > today && !used.has(other)
        )
        .map((other) => ({
          changes: [
            {
              from: workout,
              to: forReadiness(
                workout,
                moved(workout, other.date, reason('swapped', { from: today }))
              ),
            },
            {
              from: other,
              to: forReadiness(
                other,
                moved(other, today, reason('swapped', { from: other.date }))
              ),
            },
          ],
          reason: reason('easier-day', {
            change: 'swapped',
            ...said,
            to: other.date,
            withSport: other.sport,
            withKind: other.kind,
          }),
        })),
    ]
    for (const candidate of candidates) {
      const changes = [
        ...chosen.flatMap((each) => each.changes),
        ...candidate.changes,
      ]
      const trims = made(changes)
      if (trims === null) continue
      chosen.push(candidate)
      buildsBack = trims
      for (const { from } of candidate.changes) used.add(from)
      break
    }
  }
  if (chosen.length === 0) return null
  return {
    changes: chosen.flatMap((each) => each.changes),
    buildsBack,
    reasons: [
      reason('readiness', { judgement }),
      ...readiness.reasons.map(({ code, params }) => reason(code, params)),
      ...chosen.map((each) => each.reason),
    ],
  }
}
