import { buildBackGradually } from './build-back'
import { changeChecker } from './check'
import type { Day } from './days'
import type { PlanInput } from './inputs'
import { BANDS, loadOf } from './intensity'
import { moved, type OptionChange, shortened, withChanges } from './options'
import {
  type EnduranceWorkout,
  type Reason,
  reason,
  type SeasonPlan,
  type Workout,
} from './plan'
import { EASY_LEAST_MINUTES } from './rules'

/** How the Coach answers a Missed Workout, as `GLOSSARY.md` names it. */
export type Resolution = 'skip' | 'reschedule' | 'replace'

export interface MissedResolution {
  readonly missed: Workout
  readonly resolution: Resolution
  /** The later Workout it takes the place of; null for a skip. */
  readonly instead: Workout | null
  /** Why, for the Proposal: `missed-workout`, with the day, Sport, kind and Resolution. */
  readonly reason: Reason
}

export interface ResolvedMissed {
  /** One for each Missed Workout, in day order. */
  readonly resolutions: readonly MissedResolution[]
  /** Each later Workout given up or shortened, and what it becomes. */
  readonly changes: readonly OptionChange[]
}

// What a Week is built around; easy volume, strength and a race are never made up.
const KEY_KINDS: ReadonlySet<Workout['kind']> = new Set(['hard', 'long'])

const STEP_MINUTES = 5

const byDay = (a: Workout, b: Workout) =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : 0

const sizeOf = (w: Workout) =>
  w.kind === 'goal-event'
    ? { load: 0, minutes: 0 }
    : { load: w.trainingLoad, minutes: w.minutes }

const goalEventOf = (workout: Workout): Record<string, string> => {
  const purpose = workout.reasons.find(({ code }) => code === 'purpose')
  const id = purpose?.params.goalEvent
  return id === undefined ? {} : { goalEvent: String(id) }
}

// Five minutes off an easy session, never below the shortest easy one, to make room for a missed one.
const trimmed = (w: Workout, minutes: number): Workout | null => {
  if (w.kind !== 'easy' || 'repeats' in w.main) return null
  const to = w.minutes - STEP_MINUTES
  if (to < EASY_LEAST_MINUTES) return null
  const easy: EnduranceWorkout = {
    ...w,
    minutes: to,
    trainingLoad: Math.round(loadOf(to, BANDS[w.main.intensity].factor)),
    main: { ...w.main, minutes: to },
    reasons: [
      ...w.reasons.filter(
        ({ code }) => code !== 'week-load' && code !== 'makes-room'
      ),
      reason('makes-room', { from: minutes }),
    ],
  }
  return easy
}

/**
 * Answers Missed Workouts together, never cramming them into the rest of
 * their Week. An easy session, strength or a Goal Event is skipped, since
 * easy volume is never made up. A hard or long session takes the place of a
 * later easy session of its Sport in its Week, as it was planned
 * (reschedule) or else shortened (replace), with the Week's other later easy
 * sessions shortened five minutes at a time to make room, so the rest of the
 * Week never holds more Training Load or time than the plan had and no day
 * gains a session; one `checkChange` refuses, or with no room, is skipped.
 * Only days after `today` change.
 */
export const resolveMissed = (
  input: PlanInput,
  plan: SeasonPlan,
  missed: readonly Workout[],
  today: Day
): ResolvedMissed => {
  const check = changeChecker(input, plan)
  const weeks = plan.phases.flatMap((phase) => phase.weeks)
  // Each later Workout as the plan had it, and as the Resolutions so far leave it.
  const changed = new Map<Workout, Workout>()
  const given = new Set<Workout>()
  const fits = (more: ReadonlyMap<Workout, Workout>): boolean => {
    const all = [...new Map([...changed, ...more])].map(([from, to]) => ({
      from,
      to,
    }))
    const after = withChanges(plan, all)
    // Checked as `draftProposal` will draft it, with the later Weeks trimmed to build back.
    const trims = buildBackGradually(input, plan, after)
    return (
      check(trims.length === 0 ? after : withChanges(plan, [...all, ...trims]))
        .length === 0
    )
  }
  // The missed one in place of `instead`, and the other later easy sessions shortened until the rest of the Week holds no more than before.
  const placing = (
    as: Workout,
    instead: Workout,
    later: readonly Workout[]
  ): Map<Workout, Workout> | null => {
    const now = (w: Workout) => changed.get(w) ?? w
    const placed = moved(
      as,
      instead.date,
      reason('rescheduled', { from: as.date })
    )
    const more = new Map([[instead, placed]])
    let load = sizeOf(placed).load - sizeOf(now(instead)).load
    let minutes = sizeOf(placed).minutes - sizeOf(now(instead)).minutes
    while (load > 0 || minutes > 0) {
      const longest = later
        .filter((w) => w !== instead && !given.has(w))
        .flatMap((w) => {
          const at = more.get(w) ?? now(w)
          const to = trimmed(at, sizeOf(w).minutes)
          return to === null ? [] : [{ w, at, to }]
        })
        .toSorted(
          (a, b) =>
            sizeOf(b.at).minutes - sizeOf(a.at).minutes || byDay(a.w, b.w)
        )[0]
      if (longest === undefined) return null
      more.set(longest.w, longest.to)
      load -= sizeOf(longest.at).load - sizeOf(longest.to).load
      minutes -= sizeOf(longest.at).minutes - sizeOf(longest.to).minutes
    }
    return more
  }
  const resolve = (workout: Workout): MissedResolution => {
    const about = {
      date: workout.date,
      sport: workout.sport,
      kind: workout.kind,
    }
    const skip = (why: string): MissedResolution => ({
      missed: workout,
      resolution: 'skip',
      instead: null,
      reason: reason('missed-workout', { ...about, resolution: 'skip', why }),
    })
    if (!KEY_KINDS.has(workout.kind)) return skip('not-made-up')
    const later = (
      weeks.find((week) => week.workouts.includes(workout))?.workouts ?? []
    ).filter((other) => other.date > today && !given.has(other))
    const ways: [Resolution, Workout | null][] = [
      ['reschedule', workout],
      // Any shorter version, even a minute shorter, since the other way is skipping it.
      ['replace', shortened(workout)],
    ]
    for (const [resolution, as] of ways)
      for (const instead of later) {
        if (
          as === null ||
          instead.kind !== 'easy' ||
          instead.sport !== workout.sport
        )
          continue
        const more = placing(as, instead, later)
        if (more === null || !fits(more)) continue
        for (const [from, to] of more) changed.set(from, to)
        given.add(instead)
        return {
          missed: workout,
          resolution,
          instead,
          reason: reason('missed-workout', {
            ...about,
            resolution,
            to: instead.date,
            ...goalEventOf(workout),
          }),
        }
      }
    return skip('no-room')
  }
  const resolutions = missed.toSorted(byDay).map(resolve)
  return {
    resolutions,
    changes: [...changed].map(([from, to]) => ({ from, to })),
  }
}
