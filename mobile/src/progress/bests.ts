import type { BestEffort, PowerCurvePoint, Sport } from '@repo/contracts'

import { formatBestTime, formatLongMonth, formatPower } from '@/format/format'

/** Bests are a run's fastest times over set distances, or a ride's most power for set durations. */
export type BestsSport = 'run' | 'ride'

/** What an Activity brings to the bests, as the phone keeps it: each list null until measured, and empty when measured with none. */
export interface BestsActivity {
  readonly id: string
  readonly sport: Sport
  readonly startedAt: Date
  readonly bestEfforts: readonly BestEffort[] | null
  readonly powerCurve: readonly PowerCurvePoint[] | null
  /** The athlete hid all its efforts from their bests, such as for a GPS glitch. */
  readonly bestsHidden: boolean
  /** The distances or durations of the efforts the athlete hid one by one. */
  readonly hiddenEfforts: readonly number[]
}

/** The distances of a run's bests in metres, and the durations of a ride's in seconds, shortest first, as the API measures them. */
export const MEASURES: Record<BestsSport, readonly number[]> = {
  run: [400, 1000, 5000, 10000, 21097.5, 42195],
  ride: [5, 60, 300, 1200, 3600],
}

const DAY_MS = 86_400_000
const YEAR_MS = 365 * DAY_MS
// A best stays new for four weeks, so an athlete who opens Progress now and then still sees it.
const NEW_MS = 28 * DAY_MS

/** One Activity's effort over one distance or duration: seconds for a run, watts for a ride. */
export interface Effort {
  readonly activityId: string
  readonly at: Date
  readonly value: number
}

/** The best over one distance or duration in the last 12 months, and the best it beat, as `bestBeaten` finds it. */
export interface Best {
  readonly sport: BestsSport
  readonly measure: number
  /** None when no Activity covered it in the last 12 months. */
  readonly effort: Effort | undefined
  /** None when it beat nothing, such as the first one in a year. */
  readonly previous: Effort | undefined
  /** It beat a best, and `stillNew` holds. */
  readonly isNew: boolean
}

/** A best an Activity set, with the best it beat. */
export interface NewBest {
  readonly sport: BestsSport
  readonly measure: number
  readonly effort: Effort
  readonly previous: Effort
}

const SPORT_OF: Record<BestsSport, Sport> = { run: 'running', ride: 'cycling' }

/*
 * Efforts no person has managed, by distance or duration as in MEASURES: a
 * run's fewest seconds, 4 to 7% past the world record, and a ride's most
 * watts, about 20 to 40% past world-class power. The server's `PLAUSIBLE_BEST`, in the engine's `insights.ts`,
 * holds the same numbers and says where they come from.
 */
export const PLAUSIBLE: Record<BestsSport, readonly number[]> = {
  run: [40, 125, 720, 1500, 3240, 6900],
  ride: [3000, 1600, 800, 650, 600],
}

const better = (sport: BestsSport, a: number, b: number) =>
  sport === 'run' ? a < b : a > b

// The API echoes the distances it was asked for, possibly as 21097.50000001, so a distance matches within a metre.
// Only its own Sport's list, since one whose Sport changed at the Provider keeps the other's until measured again.
/** An Activity's effort over one distance or duration, whether hidden or past PLAUSIBLE or not. */
export const effortOf = (
  activity: BestsActivity,
  sport: BestsSport,
  measure: number
): number | undefined =>
  activity.sport !== SPORT_OF[sport]
    ? undefined
    : sport === 'run'
      ? activity.bestEfforts?.find(
          ({ meters }) => Math.abs(meters - measure) < 1
        )?.seconds
      : activity.powerCurve?.find(({ seconds }) => seconds === measure)?.watts

const plausible = (sport: BestsSport, measure: number, value: number) => {
  const limit = PLAUSIBLE[sport][MEASURES[sport].indexOf(measure)]
  return limit === undefined || !better(sport, value, limit)
}

/** The athlete hid an Activity's effort over one distance or duration, alone or with all of its efforts. */
export const isHidden = (activity: BestsActivity, measure: number): boolean =>
  activity.bestsHidden ||
  activity.hiddenEfforts.some((each) => Math.abs(each - measure) < 1)

// An effort past PLAUSIBLE, or one the athlete hid, counts as never measured over that distance or duration.
const effortsOf = (
  activities: readonly BestsActivity[],
  sport: BestsSport,
  measure: number
): Effort[] =>
  activities.flatMap((activity) => {
    const value = effortOf(activity, sport, measure)
    return value === undefined ||
      isHidden(activity, measure) ||
      !plausible(sport, measure, value)
      ? []
      : [{ activityId: activity.id, at: activity.startedAt, value }]
  })

// The earliest of equal efforts keeps the best, since it set it first.
const bestOf = (sport: BestsSport, efforts: readonly Effort[]) =>
  efforts.reduce<Effort | undefined>(
    (best, effort) =>
      best === undefined ||
      better(sport, effort.value, best.value) ||
      (effort.value === best.value && effort.at < best.at)
        ? effort
        : best,
    undefined
  )

const between = (at: Date, from: number, to: number) =>
  at.getTime() >= from && at.getTime() < to

// The end of the day `today` falls in, so an effort from this morning counts today.
const endOf = (today: Date) =>
  new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)

/**
 * The rule for a new best, used everywhere one is marked: an effort beat a
 * best when it is faster, or more power, than every effort over the same
 * distance or duration in the 12 months before it, and every run, or ride,
 * of those 12 months has been measured, so a year still filling in calls
 * nothing new. An effort past PLAUSIBLE, or one the athlete hid, counts for
 * nothing. Answers the best it beat, or none, such as for the
 * first effort in a year.
 */
export const bestBeaten = (
  activities: readonly BestsActivity[],
  sport: BestsSport,
  measure: number,
  effort: Effort
): Effort | undefined => {
  const at = effort.at.getTime()
  const year = activities.filter(
    (activity) =>
      activity.sport === SPORT_OF[sport] &&
      !activity.bestsHidden &&
      between(activity.startedAt, at - YEAR_MS, at)
  )
  const measured = year.every((activity) =>
    sport === 'run'
      ? activity.bestEfforts !== null
      : activity.powerCurve !== null
  )
  const before = bestOf(sport, effortsOf(year, sport, measure))
  return measured &&
    before !== undefined &&
    better(sport, effort.value, before.value)
    ? before
    : undefined
}

/** A best stays new for four weeks from the day it was set, on the Bests screen and on its Activity alike. */
export const stillNew = (effort: Effort, today: Date): boolean =>
  endOf(today).getTime() - effort.at.getTime() <= NEW_MS

/** A sport's bests over the last 12 months to the end of today, one for each distance or duration, shortest first. */
export const bestsOf = (
  activities: readonly BestsActivity[],
  sport: BestsSport,
  today: Date
): Best[] => {
  const end = endOf(today).getTime()
  return MEASURES[sport].map((measure) => {
    const effort = bestOf(
      sport,
      effortsOf(activities, sport, measure).filter(({ at }) =>
        between(at, end - YEAR_MS, end)
      )
    )
    const previous =
      effort === undefined
        ? undefined
        : bestBeaten(activities, sport, measure, effort)
    return {
      sport,
      measure,
      effort,
      previous,
      isNew:
        effort !== undefined &&
        previous !== undefined &&
        stillNew(effort, today),
    }
  })
}

/** The bests one Activity set that are still new, shortest first. */
export const newBestsOf = (
  activities: readonly BestsActivity[],
  activityId: string,
  today: Date
): NewBest[] =>
  (['run', 'ride'] as const).flatMap((sport) =>
    MEASURES[sport].flatMap((measure) => {
      const effort = effortsOf(activities, sport, measure).find(
        (each) => each.activityId === activityId
      )
      if (effort === undefined || !stillNew(effort, today)) return []
      const previous = bestBeaten(activities, sport, measure, effort)
      return previous === undefined
        ? []
        : [{ sport, measure, effort, previous }]
    })
  )

/** One of an Activity's efforts the athlete may hide from their bests, or show again. */
export interface HideableEffort {
  readonly sport: BestsSport
  readonly measure: number
  readonly value: number
  readonly hidden: boolean
}

/**
 * The efforts of one Activity worth hiding one by one, shortest first: each
 * that holds a best on the Bests screen or is new on its card, and each the
 * athlete hid, so it can be shown again. None while all of them are hidden.
 */
export const hideableEfforts = (
  activities: readonly BestsActivity[],
  activityId: string,
  today: Date
): HideableEffort[] => {
  const activity = activities.find(({ id }) => id === activityId)
  const sport = (['run', 'ride'] as const).find(
    (each) => SPORT_OF[each] === activity?.sport
  )
  if (activity === undefined || sport === undefined || activity.bestsHidden)
    return []
  const standing = bestsOf(activities, sport, today)
  const fresh = newBestsOf(activities, activityId, today)
  return MEASURES[sport].flatMap((measure) => {
    const value = effortOf(activity, sport, measure)
    if (value === undefined || !plausible(sport, measure, value)) return []
    const hidden = isHidden(activity, measure)
    const counted =
      standing.some(
        (best) =>
          best.measure === measure && best.effort?.activityId === activityId
      ) || fresh.some((best) => best.measure === measure)
    return hidden || counted ? [{ sport, measure, value, hidden }] : []
  })
}

const newest = <B extends { readonly effort: Effort | undefined }>(
  bests: readonly B[]
): B | undefined =>
  bests.reduce<B | undefined>(
    (latest, best) =>
      best.effort !== undefined &&
      (latest?.effort === undefined || best.effort.at > latest.effort.at)
        ? best
        : latest,
    undefined
  )

/** The newest best still new, for the "New best" card. */
export const latestNew = (bests: readonly Best[]): NewBest | undefined => {
  const best = newest(bests.filter(({ isNew }) => isNew))
  return best?.effort === undefined || best.previous === undefined
    ? undefined
    : { ...best, effort: best.effort, previous: best.previous }
}

/** The sports with a best in the last 12 months, run first, each a segment on the Bests screen. */
export const sportsWithBests = (
  bests: Record<BestsSport, readonly Best[]>
): BestsSport[] =>
  (['run', 'ride'] as const).filter((sport) =>
    bests[sport].some(({ effort }) => effort !== undefined)
  )

const RUN_NAMES: Record<number, string> = {
  400: '400 m',
  1000: '1 km',
  5000: '5 km',
  10000: '10 km',
  21097.5: 'half marathon',
  42195: 'marathon',
}

const RIDE_NAMES: Record<number, string> = {
  5: '5 s',
  60: '1 min',
  300: '5 min',
  1200: '20 min',
  3600: '1 h',
}

/** "10 km", "half marathon" or "20 min", as inside a sentence. */
export const measureName = (sport: BestsSport, measure: number): string =>
  (sport === 'run' ? RUN_NAMES : RIDE_NAMES)[measure] ?? ''

/** "Half marathon", as a row's title. */
export const measureTitle = (sport: BestsSport, measure: number): string => {
  const name = measureName(sport, measure)
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** "46:12" for a run, "285 W" for a ride. */
export const effortValue = (sport: BestsSport, value: number): string =>
  sport === 'run' ? formatBestTime(value) : formatPower(value)

/** "10 km in 46:12", or "20 min at 285 W". */
export const bestLine = (
  sport: BestsSport,
  measure: number,
  effort: Effort
): string =>
  `${measureName(sport, measure)} ${sport === 'run' ? 'in' : 'at'} ${effortValue(sport, effort.value)}`

const fasterBy = (seconds: number): string => {
  const whole = Math.round(seconds)
  if (whole < 60) return `${whole} s`
  const rest = whole % 60
  return rest === 0
    ? `${Math.floor(whole / 60)} min`
    : `${Math.floor(whole / 60)} min ${rest} s`
}

/** How a new best beat the one before: "38 s faster than your best from October", or "12 W more than …". */
export const gainLine = ({ sport, effort, previous }: NewBest, now: Date) => {
  const gain =
    sport === 'run'
      ? `${fasterBy(previous.value - effort.value)} faster`
      : `${Math.round(effort.value - previous.value)} W more`
  return `${gain} than your best from ${formatLongMonth(previous.at, now)}`
}

const capitalised = (line: string) =>
  line.charAt(0).toUpperCase() + line.slice(1)

/** The Bests row's line on the Progress index: the newest new best, or else the newest best; none without any. */
export const bestsLine = (bests: readonly Best[]): string | undefined => {
  const fresh = latestNew(bests)
  if (fresh !== undefined)
    return `New: ${bestLine(fresh.sport, fresh.measure, fresh.effort)}`
  const latest = newest(bests)
  return latest?.effort === undefined
    ? undefined
    : capitalised(bestLine(latest.sport, latest.measure, latest.effort))
}

/** A ride's best-power curve: the most power for each duration over the 12 months to the end of today, or over the 12 months before those with `yearsAgo` 1. */
export const powerCurveOf = (
  activities: readonly BestsActivity[],
  today: Date,
  yearsAgo = 0
): PowerCurvePoint[] => {
  const end = endOf(today).getTime() - yearsAgo * YEAR_MS
  return MEASURES.ride.flatMap((seconds) => {
    const best = bestOf(
      'ride',
      effortsOf(activities, 'ride', seconds).filter(({ at }) =>
        between(at, end - YEAR_MS, end)
      )
    )
    return best === undefined ? [] : [{ seconds, watts: best.value }]
  })
}
