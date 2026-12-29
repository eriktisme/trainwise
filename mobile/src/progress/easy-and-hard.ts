import {
  type PlannedPhase,
  type PlannedStep,
  ZONE_KIND_OF_INTENSITY,
  type ZoneKind,
  type ZoneTime,
} from '@repo/contracts'

import { and, gte, inArray } from 'drizzle-orm'

import { mondayOf, rangeStart } from '@/analytics/hours'
import { addDays } from '@/condition/condition'
import type { Database } from '@/db/database'
import { activities } from '@/db/schema'
import { formatDay, formatDuration } from '@/format/format'
import { dayOf } from '@/plan/days'
import { stepsOf } from '@/plan/workout-detail'

/** The weeks the screen draws a bar for, this one last. */
export const SHOWN_WEEKS = 6

/** The weeks the card on top adds up. */
export const CARD_WEEKS = 4

/** How far under the plan's easy share a week's own must fall, in percentage points, for its note. */
export const WELL_UNDER = 8

/** The least time in zones a week needs for its note, so one short week never gets it. */
export const LEAST_FOR_NOTE = 2 * 3600

export const ZONE_KINDS: readonly ZoneKind[] = ['easy', 'steady', 'hard']

/** Seconds in each kind. */
export type Split = Readonly<Record<ZoneKind, number>>

export interface ZonedActivity {
  readonly startedAt: Date
  readonly timeInZones: readonly ZoneTime[] | null
  /** The Workout it carried out, if any. */
  readonly workoutId?: string | null
}

/** What a Season Plan Version holds that its split is read from. */
export interface PlanSteps {
  readonly phases: readonly PlannedPhase[]
  readonly steps?: readonly PlannedStep[]
}

export interface EasyWeek {
  readonly start: Date
  /** Time in zones the Activities of the week recorded. */
  readonly done: Split
  /** Time the Season Plan's runs and rides of the week hold at each kind. */
  readonly planned: Split
}

const reads = new Map<number, (db: Database) => ZonedActivity[]>()

/**
 * The read of the runs and rides since `since`, the only Activities with
 * time in zones; one for each day, since a live query needs the same read
 * from render to render.
 */
export const readZonedSince = (
  since: Date
): ((db: Database) => ZonedActivity[]) => {
  const held = reads.get(since.getTime())
  if (held !== undefined) return held
  const read = (db: Database) =>
    db
      .select({
        startedAt: activities.startedAt,
        timeInZones: activities.timeInZones,
        workoutId: activities.workoutId,
      })
      .from(activities)
      .where(
        and(
          inArray(activities.sport, ['running', 'cycling']),
          gte(activities.startedAt, since)
        )
      )
      .all()
  reads.set(since.getTime(), read)
  return read
}

export const ZONED_TABLES = [activities]

const none = (): Record<ZoneKind, number> => ({ easy: 0, steady: 0, hard: 0 })

const totalOf = (split: Split) => split.easy + split.steady + split.hard

const sum = (splits: readonly Split[]): Split =>
  splits.reduce<Record<ZoneKind, number>>((all, split) => {
    for (const kind of ZONE_KINDS) all[kind] += split[kind]
    return all
  }, none())

// An intensity this build does not know counts as none of the three.
const KIND_OF_INTENSITY: ReadonlyMap<string, ZoneKind> = new Map(
  Object.entries(ZONE_KIND_OF_INTENSITY)
)

/**
 * Time in easy, steady and hard each of the last `weeks` weeks, oldest
 * first, this week last: what the Activities recorded, and what the
 * Season Plan's steps hold, each step's minutes at its intensity's kind.
 * The plan counts only the Workouts due so far, today's once done, and
 * never a Missed Workout, so a week is held only to what it could have done.
 */
export const easyWeeks = (
  zoned: readonly ZonedActivity[],
  plan: PlanSteps | undefined,
  weeks: number,
  today: Date,
  missed: ReadonlySet<string> = new Set()
): readonly EasyWeek[] => {
  const first = rangeStart(weeks, today)
  const starts = Array.from({ length: weeks }, (_, at) =>
    addDays(first, 7 * at)
  )
  const day = dayOf(today)
  const done = new Set(zoned.flatMap(({ workoutId }) => workoutId ?? []))
  const workouts = (plan?.phases ?? [])
    .flatMap((phase) => phase.weeks.flatMap((week) => week.workouts))
    .filter(
      ({ id, date }) =>
        !(id !== undefined && missed.has(id)) &&
        (date < day || (date === day && id !== undefined && done.has(id)))
    )
  return starts.map((start) => {
    const end = addDays(start, 7)
    const recorded = none()
    for (const activity of zoned) {
      if (activity.startedAt < start || activity.startedAt >= end) continue
      for (const zone of activity.timeInZones ?? [])
        recorded[zone.kind] += zone.seconds
    }
    const planned = none()
    const [from, to] = [dayOf(start), dayOf(end)]
    for (const workout of workouts) {
      if (workout.date < from || workout.date >= to) continue
      for (const step of stepsOf(workout, plan ?? {}) ?? []) {
        const kind = KIND_OF_INTENSITY.get(step.intensity)
        if (kind !== undefined)
          planned[kind] += step.minutes * 60 * step.repeats
      }
    }
    return { start, done: recorded, planned }
  })
}

// The easy share in percent, unrounded, so a rule never turns on rounding.
const easyOf = (split: Split): number | undefined => {
  const total = totalOf(split)
  return total === 0 ? undefined : (100 * split.easy) / total
}

/** Each kind's share of the split, in whole percent adding up to 100; undefined with no time at all. */
export const sharesOf = (split: Split): Split | undefined => {
  const total = totalOf(split)
  if (total === 0) return undefined
  const exact = ZONE_KINDS.map((kind) => (100 * split[kind]) / total)
  const whole = exact.map(Math.floor)
  const remainders = exact.map((each, at) => each - (whole[at] ?? 0))
  // The largest remainders take what rounding down left, so the bar's three numbers make 100; Hermes has no toSorted.
  for (
    let left = 100 - whole.reduce((all, each) => all + each, 0);
    left > 0;
    left -= 1
  ) {
    const at = remainders.reduce(
      (best, each, index) => (each > (remainders[best] ?? 0) ? index : best),
      0
    )
    whole[at] = (whole[at] ?? 0) + 1
    remainders[at] = -1
  }
  return { easy: whole[0] ?? 0, steady: whole[1] ?? 0, hard: whole[2] ?? 0 }
}

/** The easy share of a span, in percent, unrounded: what was done, and what the plan held, where it held any runs or rides. */
export interface EasyShare {
  readonly done: number
  readonly planned: number | undefined
}

const easyShareOf = (weeks: readonly EasyWeek[]): EasyShare | undefined => {
  const done = easyOf(sum(weeks.map((week) => week.done)))
  if (done === undefined) return undefined
  return { done, planned: easyOf(sum(weeks.map((week) => week.planned))) }
}

/** The card's easy share, over the last four weeks; undefined with no time in zones in them, when the section has no data. */
export const cardShare = (weeks: readonly EasyWeek[]): EasyShare | undefined =>
  easyShareOf(weeks.slice(-CARD_WEEKS))

/**
 * Whether a week's easy share is well under its plan's, which earns it a
 * gentle note; never for a week without a plan, or with under two hours in zones.
 * Only the easy share is compared: a sweet-spot ride counts hard on the watch
 * but steady in the plan, which never moves the easy share.
 */
export const easyTooHard = (week: EasyWeek): boolean => {
  const share = easyShareOf([week])
  if (share?.planned === undefined) return false
  if (totalOf(week.done) < LEAST_FOR_NOTE) return false
  return share.planned - share.done >= WELL_UNDER
}

/** The Easy and hard row's line on the Progress index, such as "78% easy, plan 80%". */
export const easyAndHardLine = (share: EasyShare): string =>
  share.planned === undefined
    ? `${Math.round(share.done)}% easy`
    : `${Math.round(share.done)}% easy, plan ${Math.round(share.planned)}%`

/** The sentence under the card's number: only how it stands against the plan's, never why. */
export const describeShare = (share: EasyShare): string => {
  if (share.planned === undefined)
    return 'There is no plan for these weeks to compare with.'
  const [done, planned] = [Math.round(share.done), Math.round(share.planned)]
  if (done === planned) return `The same as the plan's ${planned}% easy.`
  const gap = Math.abs(done - planned)
  return `${gap} ${gap === 1 ? 'point' : 'points'} ${done < planned ? 'under' : 'over'} the plan's ${planned}% easy.`
}

/** A week's bar in words, as its row shows and VoiceOver reads it. */
export const describeWeek = (
  week: EasyWeek,
  today: Date
): {
  readonly when: string
  readonly shares: Split | undefined
  /** The plan's easy share that week, in whole percent. */
  readonly planned: number | undefined
  readonly detail: string
  readonly label: string
} => {
  const when =
    week.start.getTime() === mondayOf(today).getTime()
      ? 'This week'
      : `Week of ${formatDay(week.start, today)}`
  const shares = sharesOf(week.done)
  const exact = easyOf(week.planned)
  const planned = exact === undefined ? undefined : Math.round(exact)
  const plan = planned === undefined ? [] : [`plan ${planned}% easy`]
  if (shares === undefined) {
    const detail = ['No time in zones', ...plan].join(' · ')
    return { when, shares, planned, detail, label: `${when}: ${detail}` }
  }
  const detail = [
    `${formatDuration(totalOf(week.done))} in zones`,
    ...plan,
  ].join(' · ')
  const split = ZONE_KINDS.map((kind) => `${shares[kind]}% ${kind}`)
  return {
    when,
    shares,
    planned,
    detail,
    label: `${when}: ${split.join(', ')}. ${detail}`,
  }
}
