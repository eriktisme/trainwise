import type {
  InterruptionType,
  PlannedExercise,
  PlannedPhase,
  PlannedReason,
} from '@repo/contracts'

import { addDays } from '@/plan/days'
import type { GoalEventFacts } from '@/plan/season'
import {
  type DayWorkout,
  daysOf,
  doneOfPlanned,
  type SeasonWeek,
  seasonPlace,
  seasonSpanOf,
  type TrainedActivity,
  trainedIn,
  type WeekTrack,
  weekOfToday,
  weeksOf,
} from '@/plan/week'
import { workoutTitle } from '@/plan/workout'
import type { TodayPlanned } from '@/readiness/describe'
import { whyNothingPlanned } from '@/plan/workout-reasons'

/** What Home's today slot shows, from the Season Plans the phone holds. */
export type HomePlan<P> =
  | { readonly kind: 'no-plan' }
  | { readonly kind: 'drafting' }
  /** The first Draft, waiting for approval before there is any plan. */
  | { readonly kind: 'draft' }
  | {
      readonly kind: 'plan'
      readonly current: P
      /** Whether a newer Draft waits for approval beside the current plan. */
      readonly draftWaiting: boolean
    }

export const homePlanOf = <P>(
  plans: { readonly current: P | undefined; readonly draft: unknown },
  drafting: boolean
): HomePlan<P> => {
  if (plans.current !== undefined)
    return {
      kind: 'plan',
      current: plans.current,
      draftWaiting: plans.draft !== undefined,
    }
  if (plans.draft !== undefined) return { kind: 'draft' }
  return drafting ? { kind: 'drafting' } : { kind: 'no-plan' }
}

type Plan = {
  readonly startsOn: string
  readonly phases: readonly PlannedPhase[]
  readonly exerciseLists?: readonly (readonly PlannedExercise[])[]
  readonly reasons?: readonly PlannedReason[] | null
}

type SeasonWorkout = SeasonWeek['workouts'][number]

interface TimeOffSpan {
  readonly type: InterruptionType
  readonly startsOn: string
  readonly endsOn: string | null
}

/** One of today's Workouts: as the Week shows it, and as planned, for its own screen and why it is planned. */
export interface TodayWorkout extends DayWorkout {
  readonly planned: SeasonWorkout
  readonly isGoalEvent: boolean
}

/** Today in the Season Plan. */
export type Today =
  | { readonly kind: 'before'; readonly startsOn: string }
  | { readonly kind: 'over'; readonly endsOn: string }
  | {
      readonly kind: 'rest'
      /** The next Workout, or undefined when none is left. */
      readonly next:
        | { readonly day: string; readonly title: string }
        | undefined
    }
  | {
      readonly kind: 'training'
      /** Two on a double day. */
      readonly workouts: readonly TodayWorkout[]
      readonly week: SeasonWeek
    }

/** Today's Workouts, or why there are none: a rest day, or a day outside the season. */
export const todayOf = (
  plan: Plan,
  goalEvents: readonly GoalEventFacts[],
  today: string,
  track: Omit<WeekTrack, 'activities'>
): Today => {
  const season = seasonSpanOf(plan)
  const place = seasonPlace(season, today)
  if (place === 'before') return { kind: 'before', startsOn: season.startsOn }
  if (place === 'over') return { kind: 'over', endsOn: season.endsOn }
  const weeks = weeksOf(plan.phases, plan.exerciseLists)
  const week = weeks[weekOfToday(weeks, today)]
  const day = week
    ? daysOf(week, goalEvents, today, season, {
        ...track,
        activities: [],
      }).find((each) => each.isToday)
    : undefined
  if (week === undefined || day === undefined || day.workouts.length === 0) {
    const names = new Map(goalEvents.map((event) => [event.id, event.name]))
    const next = weeks
      .flatMap((each) => each.workouts)
      .find((workout) => workout.date > today)
    return {
      kind: 'rest',
      next:
        next === undefined
          ? undefined
          : {
              day: next.date,
              title: workoutTitle(
                next,
                next.goalEventId === null
                  ? undefined
                  : names.get(next.goalEventId)
              ),
            },
    }
  }
  // daysOf keeps the Week's order, so the day's Workouts line up with its planned ones.
  const planned = week.workouts.filter((each) => each.date === today)
  return {
    kind: 'training',
    week,
    workouts: day.workouts.flatMap((shown, at) => {
      const workout = planned[at]
      return workout === undefined
        ? []
        : [
            {
              ...shown,
              planned: workout,
              isGoalEvent: workout.kind === 'goal-event',
            },
          ]
    }),
  }
}

// Every Workout today is done, so tomorrow's card takes the place under it.
const isDone = (today: Today): boolean =>
  today.kind === 'training' &&
  today.workouts.every((each) => each.status === 'done')

/** Tomorrow, which Home shows once every Workout today is done; undefined when today still holds one, or the season ends tonight. */
export const tomorrowOf = (
  plan: Plan,
  goalEvents: readonly GoalEventFacts[],
  today: Today,
  day: string,
  track: Omit<WeekTrack, 'activities'>
): Extract<Today, { kind: 'training' | 'rest' }> | undefined => {
  if (!isDone(today)) return undefined
  const next = todayOf(plan, goalEvents, addDays(day, 1), track)
  return next.kind === 'training' || next.kind === 'rest' ? next : undefined
}

/** Whether today holds Workouts, nothing planned, or no plan covers it, so Readiness advises only on training there is. */
export const todayPlannedOf = (
  plan: Plan | undefined,
  today: string
): TodayPlanned => {
  if (plan === undefined) return 'no-plan'
  const kind = todayOf(plan, [], today, {
    done: new Set(),
    missed: new Map(),
  }).kind
  if (kind === 'training') return 'training'
  return kind === 'rest' ? 'nothing' : 'no-plan'
}

export interface WeekGlance {
  /** The Monday the Week starts on, which opens it. */
  readonly monday: string
  /** "6 h 10 of 9 h 30", the time trained of the time planned, or "3 h 00 done" with none planned. */
  readonly caption: string
  readonly plannedSeconds: number
  /** The time trained on the days the plan covers, counting only training. */
  readonly doneSeconds: number
  /** Why the Week holds no Workouts, such as time off; undefined when it holds some, or does not say. */
  readonly why: string | undefined
}

/** How much of this Week's planned time is done. */
export const weekGlance = (
  plan: Plan,
  today: string,
  activities: readonly TrainedActivity[],
  timeOff: readonly TimeOffSpan[]
): WeekGlance | undefined => {
  const season = seasonSpanOf(plan)
  if (seasonPlace(season, today) !== 'during') return undefined
  const weeks = weeksOf(plan.phases, plan.exerciseLists)
  const week = weeks[weekOfToday(weeks, today)]
  if (week === undefined) return undefined
  const done = trainedIn(activities, week, season).reduce(
    (sum, each) => sum + each.durationSeconds,
    0
  )
  return {
    monday: week.startsOn,
    caption: doneOfPlanned(done, week),
    plannedSeconds: week.minutes * 60,
    doneSeconds: done,
    why: whyNothingPlanned(week, season, plan.reasons ?? [], timeOff),
  }
}

/** How many coming days Home lists under today. */
export const NEXT_DAYS = 3

/** One of the coming days under today: its Workouts, none on a rest day, and any time off over it. */
export interface NextDay {
  readonly day: string
  readonly workouts: readonly {
    readonly key: string
    /** The ID its own screen opens by, or undefined for a Goal Event's day. */
    readonly opens: string | undefined
    readonly goalEventId: string | null
    readonly title: string
    readonly minutes: number | null
  }[]
  /** The time off over the day, so a day off while injured never reads as rest. */
  readonly away: InterruptionType | undefined
}

/**
 * The coming days Home lists under today, up to `NEXT_DAYS` of them: from
 * tomorrow, or from the day after once tomorrow's card shows, and only the
 * days the plan covers.
 */
export const nextDaysOf = (
  plan: Plan,
  goalEvents: readonly GoalEventFacts[],
  today: Today,
  day: string,
  timeOff: readonly TimeOffSpan[]
): NextDay[] => {
  const season = seasonSpanOf(plan)
  const workouts = weeksOf(plan.phases, plan.exerciseLists).flatMap(
    (week) => week.workouts
  )
  const names = new Map(goalEvents.map((event) => [event.id, event.name]))
  const first = isDone(today) ? 2 : 1
  return Array.from({ length: NEXT_DAYS }, (_, at) => addDays(day, first + at))
    .filter((each) => seasonPlace(season, each) === 'during')
    .map((each) => ({
      day: each,
      workouts: workouts
        .filter((workout) => workout.date === each)
        .map((workout, at) => ({
          key: `${each}-${at}`,
          opens: workout.kind === 'goal-event' ? undefined : workout.id,
          goalEventId: workout.goalEventId,
          title: workoutTitle(
            workout,
            workout.goalEventId === null
              ? undefined
              : names.get(workout.goalEventId)
          ),
          minutes: workout.kind === 'goal-event' ? null : workout.minutes,
        })),
      away: timeOff.find(
        ({ startsOn, endsOn }) =>
          startsOn <= each && (endsOn === null || endsOn >= each)
      )?.type,
    }))
}
