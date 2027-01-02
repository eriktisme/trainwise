import { conditionOn, type LoadedDay } from './condition'
import {
  type Day,
  dayNumber,
  dayOf,
  mondayOf,
  WEEKDAYS,
  weekdayIndex,
} from './days'
import type { ResultRange, TargetForecast } from './forecast'
import type { EnduranceSport, Target } from './inputs'
import type { Phase } from './plan'
import { type Race, raceRecovery } from './recovery'
import type { Judgement } from './readiness'
import {
  type LikelyThreshold,
  rounded,
  type ThresholdMeasure,
} from './thresholds'

/*
 * What TrainWise notices that the Athlete should know, each kind by its own
 * rule. Every number is our documented default, kept here rather than in
 * rules.ts, since none changes a plan.
 */

/** The Insights that say something went well, each a Win, as `GLOSSARY.md` names it. */
export type WinKind =
  | 'threshold-up'
  | 'forecast-reached-target'
  | 'forecast-narrowed'
  | 'milestone-reached'
  | 'phase-completed'
  | 'new-best'

export type InsightKind =
  | 'fatigue-rising'
  | 'threshold-moved'
  | 'forecast-drifting'
  | 'missed-workouts-pattern'
  | 'low-readiness-mornings'
  | 'more-availability'
  | 'threshold-test'
  | 'race-recap'
  | 'next-goal-event'
  | WinKind

export type InsightCode =
  | 'fatigue-rose-weekly'
  | 'threshold-likely-moved'
  | 'forecast-slower'
  | 'weekday-missed'
  | 'low-mornings-in-a-row'
  | 'weeks-over-plan'
  | 'threshold-test-offered'
  | 'race-recapped'
  | 'recovered-nothing-ahead'
  | 'threshold-raised'
  | 'forecast-reaches-target'
  | 'forecast-range-narrower'
  | 'longest-session-done'
  | 'phase-ended'
  | 'best-set'

const WIN_KINDS: ReadonlySet<InsightKind> = new Set<WinKind>([
  'threshold-up',
  'forecast-reached-target',
  'forecast-narrowed',
  'milestone-reached',
  'phase-completed',
  'new-best',
])

/** Whether an Insight is a Win, rather than one that asks the Athlete to watch something. */
export const isWin = (kind: InsightKind): kind is WinKind => WIN_KINDS.has(kind)

export interface InsightReason {
  readonly code: InsightCode
  readonly params: Readonly<Record<string, string | number>>
}

/** One thing noticed today: `subject` tells it apart from another of its kind, so the same thing is kept as one. */
export interface Noticed {
  readonly kind: InsightKind
  readonly subject: string
  readonly reason: InsightReason
}

export interface InsightInput {
  /** The Athlete's today. */
  readonly today: Day
  /** Each Activity's Training Load on the day it started, from at least CONDITION_DAYS before today. */
  readonly loads: readonly LoadedDay[]
  /** Each stored morning's Readiness judgement of the last READINESS_DAYS days, today included; a day not judged is left out. */
  readonly readiness: readonly {
    readonly day: Day
    readonly judgement: Judgement | null
  }[]
  /** The days of the Missed Workouts of the MISSED_DAYS days before today. */
  readonly missed: readonly Day[]
  /** Each Goal Event ahead's latest Forecast and its weekly history, oldest first. */
  readonly forecasts: readonly {
    readonly goalEventId: string
    readonly targets: readonly TargetForecast[]
    readonly onTheDay: ResultRange | null
    /** What the Athlete could likely do today, whose range only what they did narrows, never the calendar. */
    readonly today: ResultRange | null
    readonly history: readonly {
      readonly weekOf: Day
      readonly onTheDay: ResultRange | null
      readonly today: ResultRange | null
    }[]
  }[]
  /** The Thresholds TrainWise proposes now, as Threshold Proposals offer them. */
  readonly thresholds: readonly LikelyThreshold[]
  /** The A or B Goal Events raced in the last RACES_DAYS, oldest first. */
  readonly races: readonly RaceDone[]
  /** Whether a Goal Event is on today or later. */
  readonly goalEventAhead: boolean
  /** Each Threshold Proposal the Athlete approved in the last WIN_DAYS days, on the day they did. */
  readonly approved: readonly {
    readonly proposalId: string
    readonly sport: EnduranceSport
    readonly measure: LikelyThreshold['measure']
    readonly from: number
    readonly to: number
    readonly on: Day
  }[]
  /** The Phases of the Season Plan the Athlete accepted last, or none. */
  readonly phases: readonly Phase[]
  /** The day and Sport of each Workout an Activity carried out in the last DONE_DAYS days, and whether in full rather than cut short. */
  readonly done: readonly {
    readonly day: Day
    readonly sport: string
    readonly completed: boolean
  }[]
  /** Each offer of more Availability waiting, as its Proposal's `more-availability` reason holds it. */
  readonly moreAvailability: readonly MoreAvailability[]
  /** Each Threshold Test waiting, as its Proposal's `threshold-test` reason holds it, with the day of the test. */
  readonly thresholdTests: readonly ThresholdTestWaiting[]
  /** Each Activity that started in the last BESTS_DAYS, with its Best Efforts and power curve. */
  readonly bests: readonly ActivityBestsDone[]
}

/** One Activity's Best Efforts: a run's fastest seconds over set distances, a ride's most watts for set durations; each null until measured, and empty when measured with none. */
export interface ActivityBestsDone {
  readonly activityId: string
  readonly sport: string
  /** When it started, as an ISO timestamp, so two on one day keep their order. */
  readonly startedAt: string
  /** The day it started on, where the Athlete was. */
  readonly day: Day
  readonly bestEfforts:
    | readonly { readonly meters: number; readonly seconds: number }[]
    | null
  readonly powerCurve:
    | readonly { readonly seconds: number; readonly watts: number }[]
    | null
  /** The Athlete hid all its Best Efforts from their bests, such as for a GPS glitch. */
  readonly bestsHidden: boolean
  /** The distances or durations of the Best Efforts the Athlete hid one by one. */
  readonly hiddenEfforts: readonly number[]
}

/** More Availability that fits two Weeks done well over plan: the hours a Week `from` and `to`, the smaller `share` of plan done, and `weekOf`, the later Week's Monday. */
export interface MoreAvailability {
  readonly weekOf: Day
  readonly from: number
  readonly to: number
  readonly share: number
}

/** A Threshold Test offered and waiting: its Sport and measure, how many days ago the Threshold was set, null when unknown, and the day of the test. */
export interface ThresholdTestWaiting {
  readonly sport: EnduranceSport
  readonly measure: ThresholdMeasure
  readonly days: number | null
  readonly on: Day
  /** Set when it is for a first Threshold. */
  readonly held?: 'none'
}

/** A Goal Event an Activity carried out, with its Targets and its Forecast on the day, kept as it stood before the race. */
export interface RaceDone extends Race {
  readonly minimumTarget: Target
  readonly stretchTarget: Target | null
  readonly onTheDay: ResultRange | null
}

// The plan lightens every 4th Week, so Fatigue rising at the end of 4 Weeks in a row rose through a Week planned lighter.
export const FATIGUE_WEEKS = 4
// And by a tenth in all, so a steady athlete's week-to-week noise is not news.
export const FATIGUE_RISE = 1.1

// One low morning in ten comes by chance; three in a row rarely do.
export const LOW_MORNINGS = 3
export const READINESS_DAYS = 14
const LOW: ReadonlySet<Judgement> = new Set(['go-easier', 'easy-only'])

// Four Weeks, so each weekday has come round four times.
export const MISSED_DAYS = 28
export const MISSED_ON_WEEKDAY = 3

// Four weeks back, a block of training: long enough for Fitness to move, short enough to still be this season.
export const FORECAST_WEEKS_BACK = 4
// 2%, the Forecast's own narrowest half-width, so a move inside its range's noise is not news.
export const FORECAST_SLOWER = 1.02

// A Win holds for a week from what it marks, so it is there for the Weekly Review, then passes, and the same thing is never noticed again.
export const WIN_DAYS = 7
// Two Weeks, so a Phase's last Week is still in it while the Phase's Win holds.
export const DONE_DAYS = 2 * WIN_DAYS
// 1% either side, the smallest step the today range moves by, so a range kept as it was is not news.
export const FORECAST_NARROWER = 0.02

const fatigueRising = ({
  today,
  loads,
}: Pick<InsightInput, 'today' | 'loads'>): Noticed[] => {
  if (loads.length === 0) return []
  // The last Week the Athlete finished, so a Week under way never counts.
  const lastSunday = mondayOf(dayNumber(today)) - 1
  const sundays = Array.from({ length: FATIGUE_WEEKS + 1 }, (_, i) =>
    dayOf(lastSunday - 7 * (FATIGUE_WEEKS - i))
  )
  const fatigue = sundays.map((day) => conditionOn(loads, day)?.fatigue ?? 0)
  const first = fatigue[0] ?? 0
  const last = fatigue.at(-1) ?? 0
  const rose = fatigue.every(
    (each, i) => i === 0 || each > (fatigue[i - 1] ?? 0)
  )
  if (first <= 0 || !rose || last < first * FATIGUE_RISE) return []
  return [
    {
      kind: 'fatigue-rising',
      subject: 'fatigue',
      reason: {
        code: 'fatigue-rose-weekly',
        params: {
          weeks: FATIGUE_WEEKS,
          from: first,
          to: last,
          through: sundays.at(-1) ?? today,
        },
      },
    },
  ]
}

// Two Weeks in a row, so one big Week, such as a holiday's, is not news.
export const OVER_PLAN_WEEKS = 2
// A fifth over plan, well past a Week's usual noise, as about 80% is the floor a Kept Week keeps.
export const OVER_PLAN_SHARE = 1.2
// As much as Availability allows.
const MOST_HOURS = 40

/** One judged Week as the offer of more Availability reads it. */
export interface WeekJudged {
  /** Its Monday. */
  readonly weekOf: Day
  readonly plannedLoad: number
  readonly doneLoad: number
  /** The minutes its plan held. */
  readonly plannedMinutes: number
}

/**
 * The Availability that fits what the Athlete did, when the last
 * OVER_PLAN_WEEKS Weeks judged, given oldest first, follow one another and
 * were each done above OVER_PLAN_SHARE of their planned Training Load, while
 * Fatigue is not rising faster than planned, since then the answer is rest.
 * The hours are the time the plan held scaled by the share done, the smaller
 * of the Weeks, down to the half hour; null when that is no more than now.
 */
export const moreAvailabilityFor = ({
  today,
  loads,
  weeks,
  hoursPerWeek,
}: Pick<InsightInput, 'today' | 'loads'> & {
  readonly weeks: readonly WeekJudged[]
  readonly hoursPerWeek: number
}): MoreAvailability | null => {
  const last = weeks.slice(-OVER_PLAN_WEEKS)
  const newest = last.at(-1)
  if (
    newest === undefined ||
    last.length < OVER_PLAN_WEEKS ||
    last.some(
      ({ weekOf }, i) =>
        dayNumber(weekOf) !==
        dayNumber(newest.weekOf) - 7 * (last.length - 1 - i)
    ) ||
    last.some(
      ({ plannedLoad, doneLoad }) =>
        plannedLoad <= 0 || doneLoad <= OVER_PLAN_SHARE * plannedLoad
    ) ||
    fatigueRising({ today, loads }).length > 0
  )
    return null
  const share = Math.min(...last.map((w) => w.doneLoad / w.plannedLoad))
  const hours = Math.min(
    MOST_HOURS,
    Math.min(
      ...last.map(
        (w) =>
          Math.floor((w.plannedMinutes * w.doneLoad) / w.plannedLoad / 30) / 2
      )
    )
  )
  return hours > hoursPerWeek
    ? {
        weekOf: newest.weekOf,
        from: hoursPerWeek,
        to: hours,
        share: Math.round(share * 100) / 100,
      }
    : null
}

// A Week far over plan is still kept, so the plan may hold less time than the Athlete has. Only while its Proposal waits and Fatigue is not rising, so declining it, or overdoing it, ends it.
const moreAvailability = (input: InsightInput): Noticed[] =>
  fatigueRising(input).length > 0
    ? []
    : input.moreAvailability.map(({ weekOf, from, to, share }) => ({
        kind: 'more-availability',
        subject: weekOf,
        reason: {
          code: 'weeks-over-plan',
          params: { weeks: OVER_PLAN_WEEKS, weekOf, share, from, to },
        },
      }))

// Only while its Proposal waits, so answering it ends it.
const thresholdTest = (input: InsightInput): Noticed[] =>
  input.thresholdTests.map(({ sport, measure, days, on, held }) => ({
    kind: 'threshold-test',
    subject: sport,
    reason: {
      code: 'threshold-test-offered',
      params: {
        sport,
        measure,
        on,
        ...(days === null ? {} : { days }),
        ...(held === undefined ? {} : { held }),
      },
    },
  }))

const thresholdMoved = ({ thresholds }: InsightInput): Noticed[] =>
  thresholds.map((likely) => ({
    kind: 'threshold-moved',
    subject: `${likely.sport}:${likely.measure}`,
    reason: {
      code: 'threshold-likely-moved',
      params: {
        sport: likely.sport,
        measure: likely.measure,
        ...(likely.current === null
          ? {}
          : { current: rounded(likely.measure, likely.current) }),
        likely: rounded(likely.measure, likely.likely),
        confidence: likely.confidence,
        days: likely.evidence.length,
        ...(likely.evidence.some(({ test }) => test === true)
          ? { by: 'test' }
          : {}),
      },
    },
  }))

const forecastDrifting = ({ today, forecasts }: InsightInput): Noticed[] => {
  const latestBack = dayOf(mondayOf(dayNumber(today)) - 7 * FORECAST_WEEKS_BACK)
  return forecasts.flatMap(({ goalEventId, targets, onTheDay, history }) => {
    const was = history.findLast(
      ({ weekOf, onTheDay: then }) => weekOf <= latestBack && then !== null
    )
    if (onTheDay === null || was === undefined || was.onTheDay === null)
      return []
    const likely = onTheDay.likelySeconds
    const before = was.onTheDay.likelySeconds
    if (likely < before * FORECAST_SLOWER) return []
    // The easiest time Target it now misses, minimum before stretch.
    const missed = targets
      .toSorted((a, b) =>
        a.which === 'minimum' ? -1 : b.which === 'minimum' ? 1 : 0
      )
      .find(({ target }) => target.kind === 'time' && target.seconds < likely)
    if (missed?.target.kind !== 'time') return []
    return [
      {
        kind: 'forecast-drifting',
        subject: goalEventId,
        reason: {
          code: 'forecast-slower',
          params: {
            goalEvent: goalEventId,
            which: missed.which,
            targetSeconds: missed.target.seconds,
            likelySeconds: Math.round(likely),
            wasSeconds: Math.round(before),
            weekOf: was.weekOf,
          },
        },
      },
    ]
  })
}

// A weekday missed again and again says the plan and the Athlete's week disagree.
const missedPattern = ({ today, missed }: InsightInput): Noticed[] => {
  const end = dayNumber(today)
  const days = missed
    .map(dayNumber)
    .filter((n) => end - MISSED_DAYS <= n && n < end)
  const counts = WEEKDAYS.map(
    (_, i) => days.filter((n) => weekdayIndex(n) === i).length
  )
  // On at least half of all missed, so weeks missed whole are not a weekday's pattern.
  return WEEKDAYS.flatMap((weekday, i) => {
    const count = counts[i] ?? 0
    return count >= MISSED_ON_WEEKDAY && count * 2 >= days.length
      ? [
          {
            kind: 'missed-workouts-pattern' as const,
            subject: weekday,
            reason: {
              code: 'weekday-missed' as const,
              params: {
                weekday,
                missed: count,
                allMissed: days.length,
                days: MISSED_DAYS,
              },
            },
          },
        ]
      : []
  })
}

const lowMornings = ({ today, readiness }: InsightInput): Noticed[] => {
  const judged = new Map(
    readiness.map(({ day, judgement }) => [day, judgement])
  )
  // Before this morning is judged, the run up to yesterday still stands.
  let n = dayNumber(today) - (judged.has(today) ? 0 : 1)
  const run: Judgement[] = []
  for (;;) {
    const judgement = judged.get(dayOf(n))
    if (judgement === undefined || judgement === null || !LOW.has(judgement))
      break
    run.push(judgement)
    n -= 1
  }
  if (run.length < LOW_MORNINGS) return []
  return [
    {
      kind: 'low-readiness-mornings',
      subject: 'readiness',
      reason: {
        code: 'low-mornings-in-a-row',
        params: {
          days: run.length,
          since: dayOf(n + 1),
          easyOnly: run.filter((each) => each === 'easy-only').length,
        },
      },
    },
  ]
}

// Six weeks reaches past the longest recovery, RECOVERY_MOST_DAYS, so its end is still seen.
export const RACES_DAYS = 42
// A week, so the recap holds through the first days of recovery and never into the next block.
export const RECAP_DAYS = 7

const met = (target: Target, seconds: number) =>
  target.kind === 'finish' || seconds <= target.seconds ? 'met' : 'missed'

const targetParams = (
  which: 'minimum' | 'stretch',
  target: Target | null,
  seconds: number
): Record<string, string | number> =>
  target === null
    ? {}
    : {
        [which]: met(target, seconds),
        ...(target.kind === 'time'
          ? { [`${which}Seconds`]: target.seconds }
          : {}),
      }

const raceRecaps = ({ today, races }: InsightInput): Noticed[] =>
  races
    .filter(({ date }) => dayNumber(today) - dayNumber(date) < RECAP_DAYS)
    .map((race) => {
      const seconds = race.durationSeconds
      const range = race.onTheDay
      return {
        kind: 'race-recap',
        subject: race.goalEventId,
        reason: {
          code: 'race-recapped',
          params: {
            goalEvent: race.goalEventId,
            sport: race.sport,
            resultSeconds: Math.round(seconds),
            ...(range === null
              ? {}
              : {
                  fastestSeconds: Math.round(range.fastestSeconds),
                  likelySeconds: Math.round(range.likelySeconds),
                  slowestSeconds: Math.round(range.slowestSeconds),
                  forecast:
                    seconds < range.fastestSeconds
                      ? 'faster'
                      : seconds > range.slowestSeconds
                        ? 'slower'
                        : 'within',
                }),
            ...targetParams('minimum', race.minimumTarget, seconds),
            ...targetParams('stretch', race.stretchTarget, seconds),
          },
        },
      }
    })

// The season they came for is over; with another Goal Event ahead, the plan simply carries on to it.
const nextGoalEvent = ({
  today,
  races,
  goalEventAhead,
}: InsightInput): Noticed[] => {
  const last = races.at(-1)
  if (goalEventAhead || last === undefined) return []
  const { until } = raceRecovery(last)
  if (until >= today) return []
  return [
    {
      kind: 'next-goal-event',
      subject: last.goalEventId,
      reason: {
        code: 'recovered-nothing-ahead',
        params: { goalEvent: last.goalEventId, recoveredOn: until },
      },
    },
  ]
}

// Whether `day` falls in the WIN_DAYS ending today.
const withinWin = (today: Day, day: Day): boolean =>
  day <= today && dayNumber(day) > dayNumber(today) - WIN_DAYS

// A faster threshold pace or a higher threshold power is the plainest sign the training worked.
const thresholdUp = ({ today, approved }: InsightInput): Noticed[] =>
  approved
    // A higher threshold heart rate is no sign of more fitness.
    .filter(
      ({ measure, from, to, on }) =>
        measure !== 'heart rate' && to > from && withinWin(today, on)
    )
    .map(({ proposalId, sport, measure, from, to, on }) => ({
      kind: 'threshold-up',
      subject: proposalId,
      reason: {
        code: 'threshold-raised',
        params: {
          sport,
          measure,
          from: rounded(measure, from),
          to: rounded(measure, to),
          on,
        },
      },
    }))

// A Forecast's Win holds from the week it happened through the next one, while the latest Forecast still shows it.
const sinceLastWeek = (today: Day): Day => dayOf(mondayOf(dayNumber(today)) - 7)

const forecastReachedTarget = ({ today, forecasts }: InsightInput): Noticed[] =>
  forecasts.flatMap(({ goalEventId, targets, onTheDay, history }) => {
    const weeks = history.flatMap(({ weekOf, onTheDay: then }) =>
      then === null ? [] : [{ weekOf, likely: then.likelySeconds }]
    )
    return targets.flatMap(({ which, target }) => {
      if (target.kind !== 'time' || onTheDay === null) return []
      // The first week it ever reached it, after one that missed it, so a Target already in reach, or reached again, is no Win.
      const first = weeks.findIndex(({ likely }) => likely <= target.seconds)
      const reached = weeks[first]
      const before = weeks[first - 1]
      if (
        reached === undefined ||
        before === undefined ||
        reached.weekOf < sinceLastWeek(today) ||
        onTheDay.likelySeconds > target.seconds
      )
        return []
      return [
        {
          kind: 'forecast-reached-target' as const,
          subject: `${goalEventId}:${which}`,
          reason: {
            code: 'forecast-reaches-target' as const,
            params: {
              goalEvent: goalEventId,
              which,
              targetSeconds: target.seconds,
              likelySeconds: Math.round(onTheDay.likelySeconds),
              wasSeconds: Math.round(before.likely),
              weekOf: reached.weekOf,
            },
          },
        },
      ]
    })
  })

const widthOf = (range: ResultRange): number =>
  (range.slowestSeconds - range.fastestSeconds) / range.likelySeconds

const forecastNarrowed = ({ today, forecasts }: InsightInput): Noticed[] =>
  forecasts.flatMap(({ goalEventId, today: now, history }) => {
    const weeks = history.flatMap(({ weekOf, today: then }) =>
      then === null ? [] : [{ weekOf, range: then }]
    )
    // The latest week whose range was narrower than every week before it, by at least FORECAST_NARROWER.
    const narrowed = weeks.findLastIndex(
      ({ range }, i) =>
        i > 0 &&
        weeks
          .slice(0, i)
          .every(
            (was) => widthOf(range) <= widthOf(was.range) - FORECAST_NARROWER
          )
    )
    const week = weeks[narrowed]
    if (
      week === undefined ||
      now === null ||
      week.weekOf < sinceLastWeek(today)
    )
      return []
    const narrowest = weeks
      .slice(0, narrowed)
      .toSorted((a, b) => widthOf(a.range) - widthOf(b.range))[0]
    if (
      narrowest === undefined ||
      widthOf(now) > widthOf(narrowest.range) - FORECAST_NARROWER
    )
      return []
    return [
      {
        kind: 'forecast-narrowed',
        subject: `${goalEventId}:${week.weekOf}`,
        reason: {
          code: 'forecast-range-narrower',
          params: {
            goalEvent: goalEventId,
            fastestSeconds: Math.round(now.fastestSeconds),
            slowestSeconds: Math.round(now.slowestSeconds),
            wasFastestSeconds: Math.round(narrowest.range.fastestSeconds),
            wasSlowestSeconds: Math.round(narrowest.range.slowestSeconds),
            weekOf: week.weekOf,
          },
        },
      },
    ]
  })

const isDone = (done: InsightInput['done'], day: Day, sport: string): boolean =>
  done.some((each) => each.day === day && each.sport === sport)

// The Milestone the plan marks with a session the Athlete carries out in full: the first long run or ride at its longest, which the app shows ahead.
const milestoneReached = ({ today, phases, done }: InsightInput): Noticed[] => {
  const completed = done.filter((each) => each.completed)
  const workouts = phases.flatMap(({ weeks }) =>
    weeks.flatMap((week) => week.workouts)
  )
  return (['running', 'cycling'] as const).flatMap((sport) => {
    const longs = workouts
      .flatMap((each) =>
        each.kind === 'long' && each.sport === sport ? [each] : []
      )
      .toSorted((a, b) => dayNumber(a.date) - dayNumber(b.date))
    const most = Math.max(0, ...longs.map(({ minutes }) => minutes))
    const first = longs.find(({ minutes }) => minutes === most)
    if (
      first === undefined ||
      !withinWin(today, first.date) ||
      !isDone(completed, first.date, sport)
    )
      return []
    return [
      {
        kind: 'milestone-reached' as const,
        subject: `longest-${sport}:${first.date}`,
        reason: {
          code: 'longest-session-done' as const,
          params: { sport, minutes: first.minutes, on: first.date },
        },
      },
    ]
  })
}

/*
 * A Phase whose last day has passed, once the Athlete carried out a Workout
 * in its last Week, so a stretch they left behind is not marked as done. A
 * Taper ends with its Goal Event, which speaks for itself.
 */
const phaseCompleted = ({ today, phases, done }: InsightInput): Noticed[] =>
  phases.flatMap((phase, i) => {
    const lastWeek = dayNumber(phase.endsOn) - 6
    if (
      phase.kind === 'taper' ||
      phase.endsOn >= today ||
      !withinWin(today, dayOf(dayNumber(phase.endsOn) + 1)) ||
      !done.some(({ day }) => dayNumber(day) >= lastWeek && day <= phase.endsOn)
    )
      return []
    return [
      {
        kind: 'phase-completed' as const,
        subject: `${phase.kind}:${phase.endsOn}`,
        reason: {
          code: 'phase-ended' as const,
          params: {
            phase: phase.kind,
            startsOn: phase.startsOn,
            endsOn: phase.endsOn,
            next: phases[i + 1]?.kind ?? 'none',
          },
        },
      },
    ]
  })

// The 12 months before an effort, as the app's Bests screen counts them.
export const BEST_YEAR_DAYS = 365
// So every Activity a Win may still mark has its whole year before it.
export const BESTS_DAYS = WIN_DAYS + BEST_YEAR_DAYS

const DAY_MS = 86_400_000

interface Effort {
  readonly sport: 'running' | 'cycling'
  /** Metres for a run, seconds for a ride. */
  readonly measure: number
  /** Seconds for a run, watts for a ride. */
  readonly value: number
  readonly activity: ActivityBestsDone
  /** When the Activity started, in milliseconds. */
  readonly at: number
}

/*
 * Efforts no person has managed, so a GPS jump or a power spike never counts
 * as a best; `PLAUSIBLE` in the app's `src/progress/bests.ts` holds the same
 * numbers. A run's are the fewest seconds, 4 to 7% past the men's world
 * records: 43.03 s, 2:11.96, 12:35.36, 26:11.00, 56:42 and 2:00:35. A ride's
 * are the most watts, about 20 to 40% past what world-class sprinters, pursuit
 * riders and Hour record riders hold, since published power is scarcer and
 * a heavier rider holds more. Never set from the Athlete's own Threshold or
 * history, so a real breakthrough always counts; the Athlete hides any other
 * false best.
 */
const PLAUSIBLE_BEST = {
  running: [
    { measure: 400, value: 40 },
    { measure: 1000, value: 125 },
    { measure: 5000, value: 720 },
    { measure: 10_000, value: 1500 },
    { measure: 21_097.5, value: 3240 },
    { measure: 42_195, value: 6900 },
  ],
  cycling: [
    { measure: 5, value: 3000 },
    { measure: 60, value: 1600 },
    { measure: 300, value: 800 },
    { measure: 1200, value: 650 },
    { measure: 3600, value: 600 },
  ],
} as const

const plausible = ({
  sport,
  measure,
  value,
}: Pick<Effort, 'sport' | 'measure' | 'value'>) => {
  const limit = PLAUSIBLE_BEST[sport].find(
    (each) => Math.abs(each.measure - measure) < 1
  )?.value
  return (
    limit === undefined ||
    (sport === 'running' ? value >= limit : value <= limit)
  )
}

// Only its own Sport's list, since one whose Sport changed at the Provider keeps the other's until measured again.
const effortsOf = (activity: ActivityBestsDone, at: number): Effort[] =>
  [
    ...(activity.sport === 'running' ? (activity.bestEfforts ?? []) : []).map(
      ({ meters, seconds }) => ({
        sport: 'running' as const,
        measure: meters,
        value: seconds,
        activity,
        at,
      })
    ),
    ...(activity.sport === 'cycling' ? (activity.powerCurve ?? []) : []).map(
      ({ seconds, watts }) => ({
        sport: 'cycling' as const,
        measure: seconds,
        value: watts,
        activity,
        at,
      })
    ),
  ].filter(
    (effort) =>
      plausible(effort) &&
      !activity.hiddenEfforts.some(
        (measure) => Math.abs(measure - effort.measure) < 1
      )
  )

const beats = (a: Effort, b: Effort): boolean =>
  a.sport === 'running' ? a.value < b.value : a.value > b.value

// The API echoes the distances it was asked for, possibly as 21097.50000001, so a distance matches within a metre.
const sameMeasure = (a: Effort, b: Effort): boolean =>
  a.sport === b.sport && Math.abs(a.measure - b.measure) < 1

/*
 * An Activity of the last WIN_DAYS with an effort better than every one over
 * the same distance or duration in the BEST_YEAR_DAYS before it, by the
 * Activity, named by its longest such best: the rule the app marks a best
 * New by. A tie beats nothing, and neither does the first effort in a year.
 * The year is the Sport's own Activities, and while one of them is not
 * measured yet its effort is unknown, so nothing is noticed until it is.
 * An effort past PLAUSIBLE_BEST, or one the Athlete hid, alone or with all
 * of its Activity's, counts for nothing, as if never measured over that
 * distance or duration.
 */
const newBest = ({ today, bests }: InsightInput): Noticed[] => {
  // Parsed and split once, since every recent Activity reads the whole year; one the Athlete hid counts nowhere.
  const timed = bests
    .filter(({ bestsHidden }) => !bestsHidden)
    .map((activity) => {
      const at = Date.parse(activity.startedAt)
      return { activity, at, efforts: effortsOf(activity, at) }
    })
  return timed.flatMap(({ activity, at, efforts }) => {
    if (efforts.length === 0 || !withinWin(today, activity.day)) return []
    // Each effort is of the Activity's own Sport, so one year serves them all.
    const year = timed.filter(
      (other) =>
        other.activity.sport === activity.sport &&
        other.at < at &&
        other.at >= at - BEST_YEAR_DAYS * DAY_MS
    )
    const measured = year.every(({ activity: other }) =>
      activity.sport === 'running'
        ? other.bestEfforts !== null
        : other.powerCurve !== null
    )
    if (!measured) return []
    const yearEfforts = year.flatMap((other) => other.efforts)
    const set = efforts.flatMap((effort) => {
      const same = yearEfforts.filter((each) => sameMeasure(each, effort))
      // The earliest of equal efforts, since it set the best first.
      const was = same.reduce<Effort | undefined>(
        (best, each) =>
          best === undefined ||
          beats(each, best) ||
          (each.value === best.value && each.at < best.at)
            ? each
            : best,
        undefined
      )
      return was === undefined || !beats(effort, was) ? [] : [{ effort, was }]
    })
    const named = set
      .toSorted((a, b) => a.effort.measure - b.effort.measure)
      .at(-1)
    if (named === undefined) return []
    const { effort, was } = named
    return [
      {
        kind: 'new-best' as const,
        subject: activity.activityId,
        reason: {
          code: 'best-set' as const,
          params: {
            activity: activity.activityId,
            sport: effort.sport,
            measure: effort.measure,
            value: effort.value,
            was: was.value,
            wasOn: was.activity.day,
            on: activity.day,
            bests: set.length,
          },
        },
      },
    ]
  })
}

/**
 * Everything TrainWise notices today that the Athlete should know, each
 * kind by its own rule, in a fixed order, so the same input always gives
 * the same Insights. It remembers nothing: the coaching context keeps each
 * one, raised once, until it is no longer noticed.
 */
export const noticeInsights = (input: InsightInput): Noticed[] => [
  ...fatigueRising(input),
  ...thresholdMoved(input),
  ...forecastDrifting(input),
  ...missedPattern(input),
  ...lowMornings(input),
  ...moreAvailability(input),
  ...thresholdTest(input),
  ...raceRecaps(input),
  ...nextGoalEvent(input),
  ...thresholdUp(input),
  ...forecastReachedTarget(input),
  ...forecastNarrowed(input),
  ...milestoneReached(input),
  ...phaseCompleted(input),
  ...newBest(input),
]
