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
  type WeekDay,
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

/** Tomorrow, which Home shows once every Workout today is done; undefined when today still holds one, or the season ends tonight. */
export const tomorrowOf = (
  plan: Plan,
  goalEvents: readonly GoalEventFacts[],
  today: Today,
  day: string,
  track: Omit<WeekTrack, 'activities'>
): Extract<Today, { kind: 'training' | 'rest' }> | undefined => {
  if (
    today.kind !== 'training' ||
    today.workouts.some((each) => each.status !== 'done')
  )
    return undefined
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

/** How a day of the Week reads at a glance: done, missed, today, planned, or rest. */
export type DayMark = 'done' | 'missed' | 'planned' | 'rest' | 'outside'

export interface GlanceDay {
  readonly day: string
  /** "M", the weekday's first letter. */
  readonly letter: string
  readonly isToday: boolean
  readonly mark: DayMark
  /** "Monday, done", as VoiceOver reads it. */
  readonly spoken: string
}

const markOf = (day: WeekDay): DayMark => {
  const { workouts } = day
  if (workouts.length === 0) return 'rest'
  if (workouts.every((each) => each.status === 'done')) return 'done'
  return workouts.some((each) => each.status === 'missed')
    ? 'missed'
    : 'planned'
}

const SPOKEN_MARKS: Readonly<Record<DayMark, string>> = {
  done: 'done',
  missed: 'missed',
  planned: 'planned',
  rest: 'rest',
  outside: 'not in your plan',
}

export interface WeekGlance<A> {
  readonly days: readonly GlanceDay[]
  /** "6 h 10 of 9 h 30", the time trained of the time planned, or "3 h 00 done" with none planned. */
  readonly caption: string
  readonly plannedSeconds: number
  /** Why the Week holds no Workouts, such as time off; undefined when it holds some, or does not say. */
  readonly why: string | undefined
  /** The Activities the caption counts: on the days the plan covers, and training. */
  readonly trained: readonly A[]
}

/** This Week's seven days, each marked, and how much of its planned time is done. */
export const weekGlance = <A extends TrainedActivity>(
  plan: Plan,
  goalEvents: readonly GoalEventFacts[],
  today: string,
  track: Omit<WeekTrack, 'activities'>,
  activities: readonly A[],
  timeOff: readonly {
    readonly type: InterruptionType
    readonly startsOn: string
    readonly endsOn: string | null
  }[]
): WeekGlance<A> | undefined => {
  const season = seasonSpanOf(plan)
  if (seasonPlace(season, today) !== 'during') return undefined
  const weeks = weeksOf(plan.phases, plan.exerciseLists)
  const week = weeks[weekOfToday(weeks, today)]
  if (week === undefined) return undefined
  const days = daysOf(week, goalEvents, today, season, {
    ...track,
    activities: [],
  }).map((day): GlanceDay => {
    const mark = day.place === 'during' ? markOf(day) : 'outside'
    return {
      day: day.day,
      letter: day.weekday.charAt(0),
      isToday: day.isToday,
      mark,
      spoken: `${day.longWeekday}${day.isToday ? ', today' : ''}, ${SPOKEN_MARKS[mark]}`,
    }
  })
  const trained = trainedIn(activities, week, season)
  const done = trained.reduce((sum, each) => sum + each.durationSeconds, 0)
  return {
    days,
    caption: doneOfPlanned(done, week),
    plannedSeconds: week.minutes * 60,
    why: whyNothingPlanned(week, season, plan.reasons ?? [], timeOff),
    trained,
  }
}
