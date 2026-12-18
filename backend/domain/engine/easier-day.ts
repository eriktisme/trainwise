import { buildBackGradually } from './build-back'
import { dayRule } from './calendar'
import { changeChecker } from './check'
import { dayNumber } from './days'
import type { PlanInput } from './inputs'
import {
  eased,
  moved,
  type OptionChange,
  noticeablyShortened,
  withChanges,
} from './options'
import { withPain } from './pain'
import {
  type Reason,
  type ReasonCode,
  reason,
  type SeasonPlan,
  type Workout,
} from './plan'
import type { Judgement, Readiness } from './readiness'
import { keepsTodayNoHarder } from './today'

/** Today made easier for Readiness: the changes, the trims that build back after them, and why. */
export interface EasierDay {
  readonly changes: readonly OptionChange[]
  readonly buildsBack: readonly OptionChange[]
  /** Each swap, as the plan has its two Workouts: the one moved off today, and the easy one brought onto it. */
  readonly swaps: readonly {
    readonly off: Workout
    readonly onto: Workout
  }[]
  /** `readiness` with its judgement and day, Readiness's own reasons, then an `easier-day` for each Workout it changes and each long session building back trims. */
  readonly reasons: readonly Reason[]
}

// A Workout Option's own reason, as one TrainWise offered for Readiness rather than one the Athlete chose.
const FOR_READINESS: Partial<Record<ReasonCode, ReasonCode>> = {
  eased: 'eased-for-readiness',
  shortened: 'shortened-for-readiness',
  swapped: 'swapped-for-readiness',
}

const forReadiness = (
  from: Workout,
  to: Workout,
  judgement: Judgement
): Workout => ({
  ...to,
  reasons: to.reasons.map((each) => {
    const code = FOR_READINESS[each.code]
    return from.reasons.includes(each) || code === undefined
      ? each
      : reason(code, { ...each.params, judgement })
  }),
})

const minutesOf = (w: Workout) => (w.kind === 'goal-event' ? 0 : w.minutes)

// Whether a hard or long session may go on that day at all, as filling a Week places one, which checkChange does not judge.
const placesOn = (input: PlanInput, plan: SeasonPlan) => {
  const withRestrictions = withPain(input)
  const calendar = {
    startsOn: dayNumber(plan.startsOn),
    availability: input.availability,
    interruptions: withRestrictions.interruptions,
    goalEvents: input.goalEvents.filter(({ date }) => date >= plan.startsOn),
    sports: [],
    strength: false,
  }
  return (workout: Workout, date: string) => {
    if (
      workout.kind === 'goal-event' ||
      workout.kind === 'strength' ||
      workout.kind === 'mobility'
    )
      return false
    const rule = dayRule(
      { ...calendar, sports: [workout.sport] },
      dayNumber(date)
    )
    return (
      rule.slots > 0 &&
      rule.sports.includes(workout.sport) &&
      (workout.kind === 'long' ? rule.long : rule.hard)
    )
  }
}

/**
 * Today's hard and long Workouts made easier when Readiness says to go
 * easier or easy only, each by the first of these that breaks no rule and
 * leaves today no harder: made easier, shortened, or as a last resort
 * swapped with the nearest later easy Workout of its Week on a day that
 * may hold it. Under easy only, a hard session shortened stays hard, so it
 * is never offered. Null on a ready day, with nothing hard or long today,
 * or when no way fits; Readiness never adds load.
 */
export const easierDay = (
  input: PlanInput,
  plan: SeasonPlan,
  readiness: Readiness
): EasierDay | null => {
  const { judgement, day: today } = readiness
  if (judgement !== 'go-easier' && judgement !== 'easy-only') return null
  if (today < plan.startsOn) return null
  const check = changeChecker(input, plan)
  // The trims building back needs, or null when the changes break a rule.
  const fits = (changes: readonly OptionChange[]) => {
    if (!keepsTodayNoHarder(plan, changes, today)) return null
    const buildsBack = buildBackGradually(
      input,
      plan,
      withChanges(plan, changes)
    )
    const whole = withChanges(plan, [...changes, ...buildsBack])
    return check(whole).length === 0 ? buildsBack : null
  }
  const week = plan.phases
    .flatMap((phase) => phase.weeks)
    .find((each) => each.workouts.some(({ date }) => date === today))
  if (week === undefined) return null
  const heavy = week.workouts.filter(
    (w) => w.date === today && (w.kind === 'hard' || w.kind === 'long')
  )
  const mayGo = placesOn(input, plan)
  const used = new Set<Workout>()
  const chosen: {
    change: readonly OptionChange[]
    reason: Reason
    swap?: { off: Workout; onto: Workout }
  }[] = []
  let buildsBack: readonly OptionChange[] = []
  for (const workout of heavy) {
    const said = { sport: workout.sport, kind: workout.kind }
    const easier = eased(input, workout)
    const shorter = noticeablyShortened(workout)
    const candidates = [
      ...(easier === null
        ? []
        : [
            {
              change: [
                {
                  from: workout,
                  to: forReadiness(workout, easier, judgement),
                },
              ],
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
              change: [
                {
                  from: workout,
                  to: forReadiness(workout, shorter, judgement),
                },
              ],
              reason: reason('easier-day', {
                change: 'shortened',
                ...said,
                from: minutesOf(workout),
                minutes: minutesOf(shorter),
              }),
            },
          ]),
      ...week.workouts
        .filter(
          (other) =>
            other.kind === 'easy' &&
            other.date > today &&
            !used.has(other) &&
            mayGo(workout, other.date)
        )
        .map((other) => ({
          swap: { off: workout, onto: other },
          change: [
            {
              from: workout,
              to: forReadiness(
                workout,
                moved(workout, other.date, reason('swapped', { from: today })),
                judgement
              ),
            },
            {
              from: other,
              to: forReadiness(
                other,
                moved(other, today, reason('swapped', { from: other.date })),
                judgement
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
      const trims = fits([
        ...chosen.flatMap((each) => each.change),
        ...candidate.change,
      ])
      if (trims === null) continue
      chosen.push(candidate)
      buildsBack = trims
      for (const { from } of candidate.change) used.add(from)
      break
    }
  }
  if (chosen.length === 0) return null
  // A long session building back shortens is said too, so none is cut silently.
  const trimmedLong = buildsBack.flatMap(({ from, to }) =>
    from.kind === 'long'
      ? [
          reason('easier-day', {
            change: 'trimmed',
            sport: from.sport,
            kind: from.kind,
            date: from.date,
            from: minutesOf(from),
            minutes: minutesOf(to),
          }),
        ]
      : []
  )
  return {
    changes: chosen.flatMap((each) => each.change),
    buildsBack,
    swaps: chosen.flatMap(({ swap }) => (swap === undefined ? [] : [swap])),
    reasons: [
      reason('readiness', { judgement, day: today }),
      ...readiness.reasons.map(({ code, params }) => reason(code, params)),
      ...chosen.map((each) => each.reason),
      ...trimmedLong,
    ],
  }
}
