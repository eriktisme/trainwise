import { dayNumber } from './days'
import type {
  EnduranceSport,
  ForecastActivity,
  ForecastInput,
  GoalEvent,
  Target,
} from './inputs'
import type { SeasonPlan } from './plan'
import { longMostMinutes } from './rules'
import { HELD_SECONDS, SHARE_OF_20_MINUTES } from './thresholds'
import { ENGINE_VERSION } from './version'

/*
 * Forecasts a Goal Event as a range with how sure it is, never as one
 * number. Its numbers live here rather than in rules.ts, since they change
 * no plan; the README gives the basis of each.
 */

/** How far back an Activity still shows what the Athlete can do. */
export const EFFORT_WINDOW_DAYS = 42
/** How many days of efforts make the evidence enough; fewer widen the range. */
export const ENOUGH_EFFORT_DAYS = 3
/** Riegel's exponent, scaling a run's time from one distance to another. */
export const RIEGEL_EXPONENT = 1.06
/** The shortest run whose whole distance and time count as an effort. */
const LEAST_EFFORT_METERS = 3000
/** A whole run counts as an effort only when its heart rate averaged at least this share of the threshold heart rate, about an hour's race. */
export const EFFORT_HEART_RATE_SHARE = 0.95
/** Riegel's formula holds for runs of about 1,500 m to about 4 hours. */
export const RIEGEL_LEAST_METERS = 1500
export const RIEGEL_MOST_SECONDS = 4 * 3600
/** Past the marathon, an ultra, no time is forecast at all. */
export const ULTRA_METERS = 42_195
/** A marathon is often written as 42.2 km, or measured a little long, and still is not an ultra. */
const ULTRA_FROM_METERS = 42_500
/** A ride longer than the held-share table reaches is not forecast. */
export const RIDE_MOST_SECONDS = 6 * 3600
/** A Threshold older than this says less about today. */
export const FRESH_THRESHOLD_DAYS = 90
/** Fitness, as the app works it out: an average of Training Load over about 42 days, from the last 252. */
const FITNESS_DAYS = 42
export const FITNESS_HISTORY_DAYS = 6 * FITNESS_DAYS
/** Fitness started from nothing is within 5% of where it would be after three of its 42 days, so a shorter history moves nothing. */
export const ENOUGH_HISTORY_DAYS = 3 * FITNESS_DAYS
/** A taper keeps the Fitness built before it, so the highest of these last days before the Goal Event counts. */
export const TAPER_KEEPS_DAYS = 21
/** The share a result moves for each share Fitness moves: our choice, unsourced. */
export const FITNESS_ELASTICITY = 0.1
/** The most a result moves by the day, per 4 weeks to go, and in all: our choice, unsourced. */
export const MOST_MOVE_PER_4_WEEKS = 0.01
export const MOST_MOVE = 0.05
/** A longest recent session below this share of what the Goal Event needs is a gap. */
export const LONG_ENOUGH_SHARE = 0.75
/** A share of the plan's due Workouts done below this is following it loosely. */
export const FOLLOWED_SHARE = 0.8
const LOOSELY_SHARE = 0.5
/** A Goal Event further than this is far off, which lowers how sure the Forecast is. */
export const FAR_OFF_WEEKS = 12
/** What a whole taper adds to a result, lost in proportion when another Goal Event takes its Weeks: our choice, below the about 3% Mujika and Padilla (2003) found typical. */
export const TAPER_GAIN = 0.02

/** Half the range's width, as a share of the likely result, except `courseUnknown`, which widens only the slow end. */
const WIDTH = {
  least: 0.02,
  fewEfforts: 0.03,
  noEfforts: 0.06,
  oldThreshold: 0.02,
  perScaling: 0.02,
  per4WeeksToGo: 0.01,
  mostForWeeksToGo: 0.06,
  followedLoosely: 0.02,
  followedVeryLoosely: 0.04,
  courseUnknown: 0.2,
} as const

/*
 * A ride on a flat course with no wind, from Martin and others (1998):
 * power at the pedals moves the rider against rolling resistance and air.
 * The rider is unknown, so a typical one stands in.
 */
const RIDE = {
  kilograms: 85,
  rollingResistance: 0.005,
  dragArea: 0.32,
  airDensity: 1.225,
  drivetrain: 0.976,
  gravity: 9.81,
} as const

/** The share of threshold power held for a ride of so many hours, within Coggan and Allen's intensity factors for events of each length. */
const HELD_SHARE_BY_HOURS: readonly (readonly [number, number])[] = [
  [1, 1],
  [2, 0.85],
  [3, 0.8],
  [4, 0.76],
  [5, 0.73],
  [6, 0.7],
]

export type ForecastConfidence = 'low' | 'medium' | 'high'

export type TargetOutlook = 'likely' | 'possible' | 'unlikely'

export type ForecastCode =
  // What it rests on
  | 'recent-efforts'
  | 'threshold'
  | 'fitness'
  | 'plan-followed'
  | 'weeks-to-go'
  // What is missing or holds it back
  | 'goal-event-passed'
  | 'beyond-model'
  | 'no-recent-efforts'
  | 'few-recent-efforts'
  | 'no-power'
  | 'no-threshold'
  | 'threshold-old'
  | 'threshold-age-unknown'
  | 'short-history'
  | 'long-session-short'
  | 'plan-followed-loosely'
  | 'course-unknown'
  | 'gives-way'
  // What would most help
  | 'show-effort'
  | 'ride-with-power'
  | 'set-threshold'
  | 'refresh-threshold'
  | 'build-long-session'
  | 'follow-plan'

/** Why, as a stable code and its numbers, so the app and the Coach word it. */
export interface ForecastReason {
  readonly code: ForecastCode
  readonly params: Readonly<Record<string, string | number>>
}

/** A result in seconds: the likely middle and how far either way it may fall. */
export interface ResultRange {
  readonly fastestSeconds: number
  readonly likelySeconds: number
  readonly slowestSeconds: number
}

export interface TargetForecast {
  readonly which: 'minimum' | 'stretch'
  readonly target: Target
  readonly outlook: TargetOutlook
}

interface Explained {
  readonly engineVersion: string
  readonly goalEventId: string
  readonly confidence: ForecastConfidence
  /** What the Forecast rests on. */
  readonly factors: readonly ForecastReason[]
  /** What is missing, or holds the result back. */
  readonly gaps: readonly ForecastReason[]
  /** What would most help, the most useful first. */
  readonly improvements: readonly ForecastReason[]
}

/** A likely result today and on the Goal Event's day, each always a range. */
export interface RangeForecast extends Explained {
  readonly kind: 'range'
  readonly today: ResultRange
  readonly onTheDay: ResultRange
  readonly targets: readonly TargetForecast[]
}

/** Nothing to forecast from, a Goal Event beyond the models, or one already past: its gaps say why, rather than a guess. */
export interface NoForecast extends Explained {
  readonly kind: 'none'
  readonly confidence: 'low'
}

export type Forecast = RangeForecast | NoForecast

const reason = (
  code: ForecastCode,
  params: Readonly<Record<string, string | number>> = {}
): ForecastReason => ({ code, params })

const round = (value: number, places: number): number =>
  Math.round(value * 10 ** places) / 10 ** places

/** A likely time, and how far it was scaled: the natural log of the ratio of the two distances or durations. */
interface Estimate {
  readonly seconds: number
  readonly scaled: number
}

/** Riegel (1981): a time over one distance scaled to another. */
const riegel = (
  seconds: number,
  meters: number,
  toMeters: number
): Estimate => ({
  seconds: seconds * (toMeters / meters) ** RIEGEL_EXPONENT,
  scaled: Math.abs(Math.log(toMeters / meters)),
})

const heldShare = (hours: number): number => {
  const first = HELD_SHARE_BY_HOURS[0] ?? [1, 1]
  if (hours <= first[0]) return first[1]
  for (let i = 1; i < HELD_SHARE_BY_HOURS.length; i++) {
    const [h0, s0] = HELD_SHARE_BY_HOURS[i - 1] ?? first
    const [h1, s1] = HELD_SHARE_BY_HOURS[i] ?? first
    if (hours <= h1) return s0 + ((s1 - s0) * (hours - h0)) / (h1 - h0)
  }
  return HELD_SHARE_BY_HOURS.at(-1)?.[1] ?? first[1]
}

// Halving the range of speeds, so the answer is the same on every machine.
const flatSpeed = (watts: number): number => {
  const { kilograms, rollingResistance, dragArea, airDensity } = RIDE
  const needs = (speed: number) =>
    (rollingResistance * kilograms * RIDE.gravity * speed +
      0.5 * airDensity * dragArea * speed ** 3) /
    RIDE.drivetrain
  let low = 0
  let high = 30
  for (let i = 0; i < 60; i++) {
    const middle = (low + high) / 2
    if (needs(middle) > watts) high = middle
    else low = middle
  }
  return low
}

/** The time a ride takes at the share of threshold power held for that long, worked out until it settles; scaled from an hour's effort. */
const rideSeconds = (thresholdWatts: number, meters: number): Estimate => {
  let seconds = 3 * 3600
  for (let i = 0; i < 30; i++)
    seconds = meters / flatSpeed(thresholdWatts * heldShare(seconds / 3600))
  return { seconds, scaled: Math.abs(Math.log(seconds / 3600)) }
}

const faster = (a: Estimate | null, b: Estimate | null): Estimate | null =>
  a === null ? b : b === null || a.seconds <= b.seconds ? a : b

// An easy run says little about a race, so only a hard one counts whole; one without heart rate cannot be told apart.
const hardEnough = (
  activity: ForecastActivity,
  thresholdHeartRate: number | null
): boolean => {
  const bands = activity.paceByHeartRate ?? []
  const seconds = bands.reduce((sum, band) => sum + band.seconds, 0)
  if (thresholdHeartRate === null || seconds === 0) return true
  const average =
    bands.reduce((sum, band) => sum + band.bpm * band.seconds, 0) / seconds
  return average >= thresholdHeartRate * EFFORT_HEART_RATE_SHARE
}

/** A run's likely time from one Activity: its whole distance when it was hard, or the pace it held at the threshold heart rate as an hour's effort. */
const runEstimate = (
  activity: ForecastActivity,
  thresholdHeartRate: number | null,
  meters: number
): Estimate | null => {
  const whole =
    activity.distanceMeters !== null &&
    activity.distanceMeters >= LEAST_EFFORT_METERS &&
    activity.durationSeconds > 0 &&
    hardEnough(activity, thresholdHeartRate)
      ? riegel(activity.durationSeconds, activity.distanceMeters, meters)
      : null
  if (thresholdHeartRate === null) return whole
  const held = (activity.paceByHeartRate ?? []).filter(
    ({ bpm }) => Math.abs(bpm - thresholdHeartRate) <= 2.5
  )
  const seconds = held.reduce((sum, band) => sum + band.seconds, 0)
  if (seconds < HELD_SECONDS) return whole
  const speed =
    held.reduce((sum, b) => sum + b.metersPerSecond * b.seconds, 0) / seconds
  return faster(whole, riegel(3600, speed * 3600, meters))
}

const rideEstimate = (
  activity: ForecastActivity,
  meters: number
): Estimate | null =>
  activity.best20MinutePower !== null && activity.best20MinutePower > 0
    ? rideSeconds(activity.best20MinutePower * SHARE_OF_20_MINUTES, meters)
    : null

interface Evidence {
  /** The likely time today, or null with nothing to go on. */
  readonly estimate: Estimate | null
  readonly effortDays: number
  /** Rides with no power to read, when no ride had any. */
  readonly ridesWithoutPower: number
  readonly thresholdSetDaysAgo: number | null
  readonly freshThreshold: boolean
  readonly hasThreshold: boolean
  readonly longestMinutes: number
}

const evidenceOf = (
  { today, goalEvent, thresholds }: ForecastInput,
  recent: readonly ForecastActivity[]
): Evidence => {
  const { sport, distanceMeters } = goalEvent
  const held = thresholds.find((each) => each.sport === sport)
  const fromThreshold =
    sport === 'running'
      ? held?.thresholdPace
        ? riegel(3600, held.thresholdPace * 3600, distanceMeters)
        : null
      : held?.thresholdPower
        ? rideSeconds(held.thresholdPower, distanceMeters)
        : null
  const bestEachDay = new Map<string, Estimate>()
  for (const activity of recent) {
    const estimate =
      sport === 'running'
        ? runEstimate(
            activity,
            held?.thresholdHeartRate ?? null,
            distanceMeters
          )
        : rideEstimate(activity, distanceMeters)
    if (estimate === null) continue
    bestEachDay.set(
      activity.on,
      faster(bestEachDay.get(activity.on) ?? null, estimate) ?? estimate
    )
  }
  // The third best day, so one or two exceptional days alone never set it.
  const days = [...bestEachDay.values()].toSorted(
    (a, b) => a.seconds - b.seconds
  )
  const fromEfforts =
    days[Math.min(ENOUGH_EFFORT_DAYS, days.length) - 1] ?? null
  const thresholdSetDaysAgo =
    held?.setOn == null ? null : dayNumber(today) - dayNumber(held.setOn)
  const freshThreshold =
    thresholdSetDaysAgo !== null && thresholdSetDaysAgo <= FRESH_THRESHOLD_DAYS
  // A Threshold left behind by enough recent efforts no longer says where the Athlete is.
  const estimate =
    !freshThreshold && days.length >= ENOUGH_EFFORT_DAYS
      ? fromEfforts
      : faster(fromThreshold, fromEfforts)
  return {
    estimate,
    effortDays: days.length,
    ridesWithoutPower:
      sport === 'cycling' && days.length === 0 ? recent.length : 0,
    thresholdSetDaysAgo,
    freshThreshold,
    hasThreshold: fromThreshold !== null,
    longestMinutes: Math.round(
      Math.max(0, ...recent.map((each) => each.durationSeconds)) / 60
    ),
  }
}

/** Fitness at the end of each day from `first` to `last`, as the app works it out, from a Training Load for each day. */
const fitnessFrom = (
  first: number,
  last: number,
  loadOn: (day: number) => number,
  from = 0
): number[] => {
  const share = 1 - Math.exp(-1 / FITNESS_DAYS)
  const each: number[] = []
  let fitness = from
  for (let day = first; day <= last; day++) {
    fitness += (loadOn(day) - fitness) * share
    each.push(fitness)
  }
  return each
}

const plannedLoads = (
  plan: SeasonPlan | null,
  after: number,
  before: number
): Map<number, number> => {
  const loads = new Map<number, number>()
  for (const workout of (plan?.phases ?? [])
    .flatMap((phase) => phase.weeks)
    .flatMap((week) => week.workouts)) {
    const day = dayNumber(workout.date)
    if (workout.kind === 'goal-event' || day <= after || day >= before) continue
    loads.set(day, (loads.get(day) ?? 0) + workout.trainingLoad)
  }
  return loads
}

/*
 * The taper this Goal Event gives up to another close to it, as the plan's
 * trade-offs name it: a taper cut short to keep another's recovery, or a B
 * raced inside an A's taper with no lighter Week of its own. Fitness alone
 * never shows it, since the highest of the last weeks counts, so the result
 * is slower by the share of the taper's gain it loses.
 */
const givesWayOf = (
  goalEvent: GoalEvent,
  plan: SeasonPlan | null
): ForecastReason | null => {
  for (const { code, params } of plan?.tradeOffs ?? []) {
    if (params.goalEvent !== goalEvent.id) continue
    const given =
      code === 'taper-cut-short' && params.for !== undefined
        ? {
            to: String(params.for),
            weeks: Number(params.weeks),
            wanted: Number(params.wanted),
          }
        : code === 'b-event-in-taper'
          ? { to: String(params.before), weeks: 0, wanted: 1 }
          : null
    if (given !== null)
      return reason('gives-way', {
        goalEvent: given.to,
        taperWeeks: given.weeks,
        wanted: given.wanted,
        slowerBy: round(TAPER_GAIN * (1 - given.weeks / given.wanted), 3),
      })
  }
  return null
}

interface FitnessOutlook {
  readonly today: number
  readonly onTheDay: number
  /** Days from the first Activity Fitness counts to today. */
  readonly historyDays: number
}

/*
 * Fitness today, over the last 252 days as the app shows it, and the Fitness
 * the Goal Event is raced on: the highest the plan reaches in its last weeks,
 * since a taper keeps it.
 */
const fitnessOf = ({
  today,
  goalEvent,
  activities,
  plan,
}: ForecastInput): FitnessOutlook => {
  const now = dayNumber(today)
  const done = new Map<number, number>()
  for (const activity of activities) {
    const day = dayNumber(activity.on)
    if (day <= now && day > now - FITNESS_HISTORY_DAYS)
      done.set(day, (done.get(day) ?? 0) + activity.trainingLoad)
  }
  if (done.size === 0) return { today: 0, onTheDay: 0, historyDays: 0 }
  const first = Math.min(...done.keys())
  const fitnessToday =
    fitnessFrom(first, now, (day) => done.get(day) ?? 0).at(-1) ?? 0
  const historyDays = now - first
  if (plan === null)
    return { today: fitnessToday, onTheDay: fitnessToday, historyDays }
  const eventDay = dayNumber(goalEvent.date)
  const planned = plannedLoads(plan, now, eventDay)
  const ahead = fitnessFrom(
    now + 1,
    eventDay - 1,
    (day) => planned.get(day) ?? 0,
    fitnessToday
  )
  const counted = [fitnessToday, ...ahead].slice(-TAPER_KEEPS_DAYS)
  return { today: fitnessToday, onTheDay: Math.max(...counted), historyDays }
}

const rangeOf = (
  seconds: number,
  halfWidth: number,
  slowerBy: number
): ResultRange => ({
  fastestSeconds: Math.round(seconds * (1 - halfWidth)),
  likelySeconds: Math.round(seconds),
  slowestSeconds: Math.round(seconds * (1 + halfWidth + slowerBy)),
})

const outlookOf = (
  target: Target,
  onTheDay: ResultRange,
  longEnough: boolean
): TargetOutlook => {
  if (target.kind === 'finish') return longEnough ? 'likely' : 'possible'
  // Short long sessions leave the distance itself in doubt, whatever the pace.
  if (target.seconds >= onTheDay.likelySeconds)
    return longEnough ? 'likely' : 'possible'
  if (target.seconds >= onTheDay.fastestSeconds) return 'possible'
  return 'unlikely'
}

const targetsOf = (
  event: GoalEvent,
  onTheDay: ResultRange,
  longEnough: boolean
): TargetForecast[] => [
  {
    which: 'minimum',
    target: event.minimumTarget,
    outlook: outlookOf(event.minimumTarget, onTheDay, longEnough),
  },
  ...(event.stretchTarget === null
    ? []
    : [
        {
          which: 'stretch' as const,
          target: event.stretchTarget,
          outlook: outlookOf(event.stretchTarget, onTheDay, longEnough),
        },
      ]),
]

const noForecast = (
  event: GoalEvent,
  gaps: readonly ForecastReason[],
  improvements: readonly ForecastReason[]
): NoForecast => ({
  kind: 'none',
  engineVersion: ENGINE_VERSION,
  goalEventId: event.id,
  confidence: 'low',
  factors: [],
  gaps,
  improvements,
})

const lowest = (
  confidence: ForecastConfidence,
  cap: ForecastConfidence
): ForecastConfidence =>
  confidence === 'low' || cap === 'low'
    ? 'low'
    : confidence === 'medium' || cap === 'medium'
      ? 'medium'
      : 'high'

/**
 * What the Athlete could likely do at a Goal Event today, and on its day if
 * the approved Season Plan goes as planned, each a range that widens with
 * thin or old data, how far the evidence is scaled, a plan followed loosely
 * and the weeks still to go.
 */
export const forecastGoalEvent = (input: ForecastInput): Forecast => {
  const { today, goalEvent, planFollowed } = input
  const sport: EnduranceSport = goalEvent.sport
  const now = dayNumber(today)
  const daysToGo = dayNumber(goalEvent.date) - now
  if (daysToGo < 0)
    return noForecast(goalEvent, [reason('goal-event-passed')], [])
  if (sport === 'running' && goalEvent.distanceMeters > ULTRA_FROM_METERS)
    return noForecast(
      goalEvent,
      [reason('beyond-model', { sport, mostMeters: ULTRA_METERS })],
      []
    )
  const recent = input.activities.filter(
    (activity) =>
      activity.sport === sport &&
      dayNumber(activity.on) <= now &&
      dayNumber(activity.on) > now - EFFORT_WINDOW_DAYS
  )
  const evidence = evidenceOf(input, recent)
  const weeksToGo = round(daysToGo / 7, 1)

  const gaps: ForecastReason[] = []
  const improvements: ForecastReason[] = []
  if (evidence.ridesWithoutPower > 0) {
    gaps.push(reason('no-power', { sport, rides: evidence.ridesWithoutPower }))
    improvements.push(reason('ride-with-power', { sport }))
  } else if (evidence.effortDays === 0) {
    gaps.push(reason('no-recent-efforts', { sport, days: EFFORT_WINDOW_DAYS }))
    improvements.push(reason('show-effort', { sport }))
  } else if (evidence.effortDays < ENOUGH_EFFORT_DAYS) {
    gaps.push(
      reason('few-recent-efforts', {
        sport,
        days: evidence.effortDays,
        needed: ENOUGH_EFFORT_DAYS,
      })
    )
    improvements.push(reason('show-effort', { sport }))
  }
  if (!evidence.hasThreshold) {
    gaps.push(reason('no-threshold', { sport }))
    improvements.push(reason('set-threshold', { sport }))
  } else if (evidence.thresholdSetDaysAgo === null) {
    gaps.push(reason('threshold-age-unknown', { sport }))
    improvements.push(reason('refresh-threshold', { sport }))
  } else if (!evidence.freshThreshold) {
    gaps.push(
      reason('threshold-old', { sport, days: evidence.thresholdSetDaysAgo })
    )
    improvements.push(reason('refresh-threshold', { sport }))
  }
  const estimate = evidence.estimate
  if (estimate === null) return noForecast(goalEvent, gaps, improvements)
  if (sport === 'cycling' && estimate.seconds > RIDE_MOST_SECONDS)
    return noForecast(
      goalEvent,
      [
        ...gaps,
        reason('beyond-model', { sport, mostHours: RIDE_MOST_SECONDS / 3600 }),
      ],
      improvements
    )
  const beyondRiegel =
    sport === 'running' &&
    (goalEvent.distanceMeters < RIEGEL_LEAST_METERS ||
      estimate.seconds > RIEGEL_MOST_SECONDS)
  if (beyondRiegel)
    gaps.push(
      reason('beyond-model', {
        sport,
        leastMeters: RIEGEL_LEAST_METERS,
        mostHours: RIEGEL_MOST_SECONDS / 3600,
      })
    )

  // As long a session as the Goal Event itself takes, as far as the plan's longest towards it.
  const neededMinutes = Math.round(
    Math.min(longMostMinutes(sport, goalEvent), estimate.seconds / 60) *
      LONG_ENOUGH_SHARE
  )
  const longEnough = evidence.longestMinutes >= neededMinutes
  if (!longEnough) {
    gaps.push(
      reason('long-session-short', {
        sport,
        longestMinutes: evidence.longestMinutes,
        neededMinutes,
      })
    )
    improvements.push(reason('build-long-session', { sport, neededMinutes }))
  }
  const followedShare =
    planFollowed === null || planFollowed.due === 0
      ? null
      : planFollowed.done / planFollowed.due
  const loosely = followedShare !== null && followedShare < FOLLOWED_SHARE
  if (loosely && planFollowed !== null) {
    gaps.push(reason('plan-followed-loosely', { ...planFollowed }))
    improvements.push(reason('follow-plan'))
  }
  const courseUnknown = sport === 'cycling'
  if (courseUnknown) gaps.push(reason('course-unknown'))
  const givesWay = givesWayOf(goalEvent, input.plan)
  if (givesWay !== null) gaps.push(givesWay)

  const fitness = fitnessOf(input)
  const shortHistory = fitness.historyDays < ENOUGH_HISTORY_DAYS
  if (shortHistory)
    gaps.push(
      reason('short-history', {
        days: fitness.historyDays,
        needed: ENOUGH_HISTORY_DAYS,
      })
    )
  const mostMove = Math.min(MOST_MOVE, (MOST_MOVE_PER_4_WEEKS * daysToGo) / 28)
  const move =
    !shortHistory && fitness.today > 0
      ? Math.max(
          -mostMove,
          Math.min(
            mostMove,
            FITNESS_ELASTICITY * (fitness.onTheDay / fitness.today - 1)
          )
        )
      : 0

  const todayWidth =
    WIDTH.least +
    (evidence.effortDays === 0
      ? WIDTH.noEfforts
      : evidence.effortDays < ENOUGH_EFFORT_DAYS
        ? WIDTH.fewEfforts
        : 0) +
    (evidence.freshThreshold ? 0 : WIDTH.oldThreshold) +
    WIDTH.perScaling * estimate.scaled
  const onTheDayWidth =
    todayWidth +
    Math.min(WIDTH.mostForWeeksToGo, (WIDTH.per4WeeksToGo * daysToGo) / 28) +
    (!loosely
      ? 0
      : followedShare !== null && followedShare < LOOSELY_SHARE
        ? WIDTH.followedVeryLoosely
        : WIDTH.followedLoosely)
  const slowerBy = courseUnknown ? WIDTH.courseUnknown : 0

  const score =
    (evidence.effortDays >= ENOUGH_EFFORT_DAYS
      ? 2
      : evidence.effortDays > 0
        ? 1
        : 0) +
    (evidence.freshThreshold ? 1 : 0) +
    (followedShare !== null && !loosely ? 1 : 0) -
    (weeksToGo > FAR_OFF_WEEKS ? 1 : 0)
  const scored: ForecastConfidence =
    score >= 4 ? 'high' : score >= 2 ? 'medium' : 'low'
  // A ride's course is unknown, a Threshold alone shows no effort, and Riegel's formula stops at its edges.
  const cap: ForecastConfidence =
    courseUnknown || evidence.effortDays === 0 || beyondRiegel
      ? 'low'
      : !longEnough || shortHistory
        ? 'medium'
        : 'high'
  const confidence = lowest(scored, cap)

  const onTheDay = rangeOf(
    (estimate.seconds / (1 + move)) *
      (1 + Number(givesWay?.params.slowerBy ?? 0)),
    onTheDayWidth,
    slowerBy
  )
  return {
    kind: 'range',
    engineVersion: ENGINE_VERSION,
    goalEventId: goalEvent.id,
    confidence,
    today: rangeOf(estimate.seconds, todayWidth, slowerBy),
    onTheDay,
    targets: targetsOf(goalEvent, onTheDay, longEnough),
    factors: [
      reason('recent-efforts', { sport, days: evidence.effortDays }),
      ...(evidence.hasThreshold
        ? [
            reason(
              'threshold',
              evidence.thresholdSetDaysAgo === null
                ? { sport }
                : { sport, days: evidence.thresholdSetDaysAgo }
            ),
          ]
        : []),
      reason('fitness', {
        today: round(fitness.today, 1),
        onTheDay: round(fitness.onTheDay, 1),
        move: round(move, 3),
      }),
      ...(planFollowed === null
        ? []
        : [reason('plan-followed', { ...planFollowed })]),
      reason('weeks-to-go', { weeks: weeksToGo }),
    ],
    gaps,
    improvements,
  }
}
