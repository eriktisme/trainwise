import { byText, type Day, dayNumber } from './days'
import type {
  CourseType,
  EnduranceSport,
  ForecastActivity,
  ForecastInput,
  GoalEvent,
  Target,
} from './inputs'
import type { EnduranceWorkout, SeasonPlan } from './plan'
import { longMostMinutes } from './rules'
import { paceAtThresholdHeartRate, SHARE_OF_20_MINUTES } from './thresholds'
import { ENGINE_VERSION } from './version'

/*
 * Forecasts a Goal Event as a range with how sure it is, never as one
 * number. Its numbers live here rather than in rules.ts, since they change
 * no plan. Each is our choice within what the source beside it gives, or ours
 * alone where it names none.
 */

/** How far back an Activity still shows what the Athlete can do. */
export const EFFORT_WINDOW_DAYS = 42
/** How many days of efforts make the evidence enough; fewer widen the range. */
export const ENOUGH_EFFORT_DAYS = 3
/** Riegel's exponent (1981), scaling a run's time from one distance to another. */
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
/** A taper keeps the Fitness built before it, so the highest of these last days before the Goal Event counts (Mujika and Padilla, 2003). */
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
  raced: -0.01,
  courseUnknown: 0.2,
} as const

/*
 * A ride with no wind, from Martin and others (1998): power at the pedals
 * moves the rider against rolling resistance, air and the climbs. Without
 * the Athlete's weight, a typical rider and bike stand in.
 */
const RIDE = {
  kilograms: 85,
  rollingResistance: 0.005,
  dragArea: 0.32,
  airDensity: 1.225,
  drivetrain: 0.976,
  gravity: 9.81,
} as const

/** A bike with its kit and bottles, added to the Athlete's own weight: our choice. */
export const BIKE_KILOGRAMS = 9
/** A course's climbing is taken at this gradient, about a typical road climb, and descended again at the same: our choice. */
export const CLIMB_GRADE = 0.05
/** The fastest a descent is ridden, braking for its bends, 54 km/h: our choice. */
export const DESCENT_MOST_METERS_PER_SECOND = 15
/**
 * The metres of climbing per kilometre, least and most, each course type
 * stands for: our choice, since no coaching or grading body publishes one set.
 * A ride turns Mountainous at Wahoo's "100 feet per mile", about 19 m/km, for
 * a route with a substantial amount of climbing, and tops out near the
 * steepest well-known sportives. A run's bands are lower, for the road runs
 * TrainWise forecasts: trail grading such as Campus Coach's calls a trail
 * rolling below 40 m/km and mountainous past 60, far above any road course.
 * https://www.wahoofitness.com/blog/by-the-numbers-distance-and-elevation/
 * https://www.campus.coach/blog/analyser-parcours-prochain-trail
 */
export const COURSE_BANDS: Readonly<
  Record<
    EnduranceSport,
    Readonly<Record<CourseType, readonly [number, number]>>
  >
> = {
  cycling: {
    flat: [0, 5],
    rolling: [5, 10],
    hilly: [10, 19],
    mountainous: [19, 30],
  },
  running: {
    flat: [0, 3],
    rolling: [3, 8],
    hilly: [8, 15],
    mountainous: [15, 30],
  },
}
/** A run's metre of climbing costs as much as this many metres on the flat, as UTMB's effort, km plus metres climbed over 100, counts it: https://www.utmb.world/utmb-index/info */
export const RUN_CLIMB_COST = 10

/** The most the Athlete's races move a result, either way: our choice, unsourced. */
export const MOST_RACE_MOVE = 0.05

/** The share of threshold power held for a ride of so many hours, within Coggan and Allen's intensity factors for events of each length. */
const HELD_SHARE_BY_HOURS: readonly (readonly [number, number])[] = [
  [1, 1],
  [2, 0.85],
  [3, 0.8],
  [4, 0.76],
  [5, 0.73],
  [6, 0.7],
]

/** A Goal Event is judged once this many Weeks of the approved Season Plan are behind the Athlete. */
export const WEEKS_TO_JUDGE = 3
/** A run or ride at least this long is a long session, whose heart-rate drift tells durability. */
export const DRIFT_LEAST_MINUTES: Readonly<Record<EnduranceSport, number>> = {
  running: 60,
  cycling: 90,
}
/** Durability counts the drift of this many of the latest long sessions. */
export const DRIFT_SESSIONS = 4
/** Heart-rate drift up to this share is steady, Friel's bar for aerobic decoupling. */
export const STEADY_DRIFT = 0.05
/** A share of the current Phase's Weeks kept at least this is consistent, as for following the plan. */
export const KEPT_ENOUGH_SHARE = FOLLOWED_SHARE

export type ForecastConfidence = 'low' | 'medium' | 'high'

export type TargetOutlook = 'likely' | 'possible' | 'unlikely'

export type ForecastCode =
  // What it rests on
  | 'recent-efforts'
  | 'threshold'
  | 'fitness'
  | 'plan-followed'
  | 'weeks-to-go'
  | 'course'
  | 'weight'
  | 'races'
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
  | 'course-type-only'
  | 'weight-unknown'
  | 'gives-way'
  // What would most help
  | 'show-effort'
  | 'ride-with-power'
  | 'set-threshold'
  | 'refresh-threshold'
  | 'build-long-session'
  | 'follow-plan'
  | 'add-course'
  | 'add-climbing'
  | 'set-weight'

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

/** What a Strong Point or a Limiter can be: the longest session, the Threshold against the Target, durability or Kept Weeks. */
export type JudgedCode =
  | 'long-session'
  | 'threshold'
  | 'durability'
  | 'consistency'

/** One thing judged against what the Goal Event needs, with its numbers, so the app and the Coach word it. */
export interface Judged {
  readonly code: JudgedCode
  readonly params: Readonly<Record<string, string | number>>
}

/** What would help a Limiter, from the approved Season Plan where it can. */
export type HelpCode =
  | 'plan-reaches'
  | 'plan-longest'
  | 'build-long-session'
  | 'next-hard-session'
  | 'hard-sessions'
  | 'next-long-session'
  | 'steady-long-sessions'
  | 'keep-weeks'

export interface Help {
  readonly code: HelpCode
  readonly params: Readonly<Record<string, string | number>>
}

/**
 * A Goal Event's Strong Point, what most helps the Athlete towards it, and
 * its Limiter, what holds its Forecast back most, with what would help; or
 * what judging still waits for, with how far along it is.
 */
export type LimiterJudgement =
  | {
      readonly kind: 'judged'
      /** Null when nothing meets what the Goal Event needs. */
      readonly strongPoint: Judged | null
      /** Null when everything does. */
      readonly limiter: Judged | null
      /** Null without a Limiter. */
      readonly help: Help | null
    }
  | {
      readonly kind: 'waiting'
      /** `sport`, the Weeks judged so far and `weeksNeeded`, and whether a long session has heart-rate drift and the Forecast a range, each 1 or 0. */
      readonly params: Readonly<Record<string, string | number>>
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
  /** Its Strong Point and Limiter, from engine 1.33.0; absent from one worked out before. */
  readonly judgement?: LimiterJudgement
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

/** A ride's course and what it carries round it: its distance, its total climbing and the rider with their bike. */
interface Ride {
  readonly meters: number
  readonly climbingMeters: number
  readonly kilograms: number
}

const rideOf = (
  meters: number,
  climbingMeters: number | null | undefined,
  weightKilograms: number | null | undefined
): Ride => ({
  meters,
  climbingMeters: climbingMeters ?? 0,
  kilograms:
    weightKilograms == null ? RIDE.kilograms : weightKilograms + BIKE_KILOGRAMS,
})

/*
 * The speed this power holds on a gradient, by halving the range of speeds,
 * so the answer is the same on every machine. Downhill the power needed dips
 * below nothing before it rises, so the speeds below the answer all need less.
 */
const speedOn = (watts: number, grade: number, kilograms: number): number => {
  const { rollingResistance, dragArea, airDensity } = RIDE
  const needs = (speed: number) =>
    ((rollingResistance + grade) * kilograms * RIDE.gravity * speed +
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

/*
 * The time a course takes at this power: its climbing up and down again at
 * CLIMB_GRADE, steeper on a course too short for that, and the rest flat,
 * so a course is taken to end where it starts.
 */
const courseSeconds = (watts: number, ride: Ride): number => {
  const { meters, climbingMeters, kilograms } = ride
  const climb = Math.min(climbingMeters / CLIMB_GRADE, meters / 2)
  if (climb <= 0) return meters / speedOn(watts, 0, kilograms)
  const grade = climbingMeters / climb
  return (
    (meters - 2 * climb) / speedOn(watts, 0, kilograms) +
    climb / speedOn(watts, grade, kilograms) +
    climb /
      Math.min(
        DESCENT_MOST_METERS_PER_SECOND,
        speedOn(watts, -grade, kilograms)
      )
  )
}

/** The time a ride takes at the share of threshold power held for that long, worked out until it settles; scaled from an hour's effort. */
const rideSeconds = (thresholdWatts: number, ride: Ride): Estimate => {
  let seconds = 3 * 3600
  for (let i = 0; i < 30; i++)
    seconds = courseSeconds(thresholdWatts * heldShare(seconds / 3600), ride)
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
  const held = paceAtThresholdHeartRate(
    activity.paceByHeartRate ?? [],
    thresholdHeartRate
  )
  if (held === null) return whole
  return faster(whole, riegel(3600, held.metersPerSecond * 3600, meters))
}

const rideEstimate = (
  activity: ForecastActivity,
  ride: Ride
): Estimate | null =>
  activity.best20MinutePower !== null && activity.best20MinutePower > 0
    ? rideSeconds(activity.best20MinutePower * SHARE_OF_20_MINUTES, ride)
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
  { today, goalEvent, thresholds, weightKilograms }: ForecastInput,
  recent: readonly ForecastActivity[],
  climbingMeters: number
): Evidence => {
  const { sport } = goalEvent
  const ride = rideOf(goalEvent.distanceMeters, climbingMeters, weightKilograms)
  // A run is scaled as the flat distance its climbing costs as much as; a ride climbs in its own model.
  const distanceMeters =
    sport === 'running'
      ? goalEvent.distanceMeters + RUN_CLIMB_COST * climbingMeters
      : goalEvent.distanceMeters
  const held = thresholds.find((each) => each.sport === sport)
  const fromThreshold =
    sport === 'running'
      ? held?.thresholdPace
        ? riegel(3600, held.thresholdPace * 3600, distanceMeters)
        : null
      : held?.thresholdPower
        ? rideSeconds(held.thresholdPower, ride)
        : null
  const bestEachDay = new Map<string, Estimate>()
  for (const activity of recent) {
    // A race counts by how it compared with training, in racesOf, so never twice.
    if (activity.race === true) continue
    const estimate =
      sport === 'running'
        ? runEstimate(
            activity,
            held?.thresholdHeartRate ?? null,
            distanceMeters
          )
        : rideEstimate(activity, ride)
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
  const freshest = [held?.setOn, held?.confirmedOn]
    .filter((day) => day != null)
    .toSorted(byText)
    .at(-1)
  const thresholdSetDaysAgo =
    freshest === undefined ? null : dayNumber(today) - dayNumber(freshest)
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
      sport === 'cycling' && days.length === 0
        ? recent.filter((each) => each.race !== true).length
        : 0,
    thresholdSetDaysAgo,
    freshThreshold,
    hasThreshold: fromThreshold !== null,
    longestMinutes: Math.round(
      Math.max(0, ...recent.map((each) => each.durationSeconds)) / 60
    ),
  }
}

/** The climbing a course was given as: one total, or a course type's band; null when neither was given. */
interface Course {
  readonly leastMeters: number
  readonly middleMeters: number
  readonly mostMeters: number
  /** The type it rests on, or null when the exact climbing was given, which outweighs it. */
  readonly courseType: CourseType | null
}

const courseOf = ({
  sport,
  distanceMeters,
  climbingMeters,
  courseType,
}: GoalEvent): Course | null => {
  if (climbingMeters != null)
    return {
      leastMeters: climbingMeters,
      middleMeters: climbingMeters,
      mostMeters: climbingMeters,
      courseType: null,
    }
  if (courseType == null) return null
  const [least, most] = COURSE_BANDS[sport][courseType]
  const kilometres = distanceMeters / 1000
  return {
    leastMeters: Math.round(least * kilometres),
    middleMeters: Math.round(((least + most) / 2) * kilometres),
    mostMeters: Math.round(most * kilometres),
    courseType,
  }
}

interface Raced {
  /** How many of the Athlete's races in the Sport compared with their training. */
  readonly races: number
  /** How much faster than their training said they raced, as a share, negative being slower. */
  readonly faster: number
}

/*
 * How the Athlete races compared with how they train: each race in the
 * Sport of the last 252 days against the likely time the efforts of the
 * 42 days before it gave for its distance and climbing, averaged, and held
 * within MOST_RACE_MOVE.
 */
const racesOf = (input: ForecastInput): Raced => {
  const { today, goalEvent, activities, thresholds } = input
  const now = dayNumber(today)
  const shares = activities
    .filter(
      (each) =>
        each.race === true &&
        each.sport === goalEvent.sport &&
        each.distanceMeters !== null &&
        each.distanceMeters > 0 &&
        dayNumber(each.on) <= now &&
        dayNumber(each.on) > now - FITNESS_HISTORY_DAYS
    )
    .flatMap((race) => {
      const day = dayNumber(race.on)
      const before = activities.filter(
        (each) =>
          each.sport === goalEvent.sport &&
          dayNumber(each.on) < day &&
          dayNumber(each.on) > day - EFFORT_WINDOW_DAYS
      )
      const { estimate } = evidenceOf(
        {
          ...input,
          today: race.on,
          goalEvent: { ...goalEvent, distanceMeters: race.distanceMeters ?? 0 },
          // A Threshold set after the race did not hold on it.
          thresholds: thresholds.flatMap(({ confirmedOn, ...each }) =>
            each.setOn !== null && each.setOn > race.on
              ? []
              : [
                  confirmedOn === undefined || confirmedOn > race.on
                    ? each
                    : { ...each, confirmedOn },
                ]
          ),
        },
        before,
        // A device that recorded no climb was indoors, on the flat.
        race.elevationGainMeters ?? 0
      )
      return estimate === null ? [] : [race.durationSeconds / estimate.seconds]
    })
  if (shares.length === 0) return { races: 0, faster: 0 }
  const share = shares.reduce((sum, each) => sum + each, 0) / shares.length
  return {
    races: shares.length,
    faster: Math.max(-MOST_RACE_MOVE, Math.min(MOST_RACE_MOVE, 1 - share)),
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
  improvements: readonly ForecastReason[],
  judgement: LimiterJudgement
): NoForecast => ({
  kind: 'none',
  engineVersion: ENGINE_VERSION,
  goalEventId: event.id,
  confidence: 'low',
  factors: [],
  gaps,
  improvements,
  judgement,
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

/** A candidate for Strong Point or Limiter, with its margin: the share it is above what the Goal Event needs, below when negative. */
interface Candidate {
  readonly judged: Judged
  readonly margin: number
}

// On equal margins, the one the Forecast leans on most comes first.
const JUDGED_ORDER: readonly JudgedCode[] = [
  'long-session',
  'threshold',
  'durability',
  'consistency',
]

/** The Target with a time, the minimum first, which the Threshold is judged against. */
const timedTarget = (goalEvent: GoalEvent): number | null => {
  for (const target of [goalEvent.minimumTarget, goalEvent.stretchTarget])
    if (target?.kind === 'time') return target.seconds
  return null
}

/*
 * The Threshold's own time for the Goal Event against the Target's, and the
 * pace or power the Target needs, found by turning Riegel's formula round
 * for a run and by halving the range of powers for a ride, so the answer is
 * the same on every machine.
 */
const thresholdCandidate = (
  { goalEvent, thresholds }: ForecastInput,
  runMeters: number,
  ride: Ride
): Candidate | null => {
  const targetSeconds = timedTarget(goalEvent)
  if (targetSeconds === null) return null
  const { sport } = goalEvent
  const held = thresholds.find((each) => each.sport === sport)
  if (sport === 'running') {
    const pace = held?.thresholdPace
    if (pace == null || pace <= 0) return null
    const seconds = riegel(3600, pace * 3600, runMeters).seconds
    const neededPace =
      runMeters / (3600 * (targetSeconds / 3600) ** (1 / RIEGEL_EXPONENT))
    return {
      judged: {
        code: 'threshold',
        params: {
          sport,
          thresholdPace: round(pace, 3),
          neededPace: round(neededPace, 3),
          targetSeconds,
        },
      },
      margin: targetSeconds / seconds - 1,
    }
  }
  const power = held?.thresholdPower
  if (power == null || power <= 0) return null
  const seconds = rideSeconds(power, ride).seconds
  let low = 1
  let high = 2000
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2
    if (rideSeconds(middle, ride).seconds > targetSeconds) low = middle
    else high = middle
  }
  return {
    judged: {
      code: 'threshold',
      params: {
        sport,
        thresholdPower: power,
        neededPower: Math.round(high),
        targetSeconds,
      },
    },
    margin: targetSeconds / seconds - 1,
  }
}

/** The latest long sessions in the Sport whose heart-rate drift was measured, newest first. */
const driftedSessions = (
  recent: readonly ForecastActivity[],
  sport: EnduranceSport
): ForecastActivity[] =>
  recent
    .filter(
      (each) =>
        each.race !== true &&
        each.heartRateDrift != null &&
        each.durationSeconds >= DRIFT_LEAST_MINUTES[sport] * 60
    )
    .toSorted((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0))
    .slice(0, DRIFT_SESSIONS)

const durabilityCandidate = (
  sessions: readonly ForecastActivity[],
  sport: EnduranceSport
): Candidate | null => {
  if (sessions.length === 0) return null
  const drift =
    sessions.reduce((sum, each) => sum + (each.heartRateDrift ?? 0), 0) /
    sessions.length
  return {
    judged: {
      code: 'durability',
      params: { sport, drift: round(drift, 3), sessions: sessions.length },
    },
    margin: STEADY_DRIFT - drift,
  }
}

const phaseOn = (plan: SeasonPlan | null, today: Day) =>
  plan?.phases.find(
    ({ startsOn, endsOn }) => startsOn <= today && today <= endsOn
  )

/** The Weeks of the current Phase the Athlete kept, of those judged so far. */
const consistencyCandidate = ({
  today,
  plan,
  judgedWeeks,
}: ForecastInput): Candidate | null => {
  const phase = phaseOn(plan, today)
  if (phase === undefined) return null
  const judged = (judgedWeeks ?? []).filter(
    ({ weekOf }) => phase.startsOn <= weekOf && weekOf <= phase.endsOn
  )
  if (judged.length === 0) return null
  const kept = judged.filter((each) => each.kept).length
  return {
    judged: {
      code: 'consistency',
      params: { kept, judged: judged.length, phase: phase.kind },
    },
    margin: kept / judged.length - KEPT_ENOUGH_SHARE,
  }
}

/** What would help a Limiter, from the Workouts the approved Season Plan holds between today and the Goal Event. */
const helpFor = (limiter: Judged, input: ForecastInput): Help => {
  const { today, goalEvent, plan } = input
  const { sport } = goalEvent
  const ahead = (plan?.phases ?? [])
    .flatMap((phase) => phase.weeks)
    .flatMap((week) => week.workouts)
    .filter(
      (workout): workout is EnduranceWorkout =>
        (workout.kind === 'long' ||
          workout.kind === 'hard' ||
          workout.kind === 'easy') &&
        workout.sport === sport &&
        workout.date > today &&
        workout.date < goalEvent.date
    )
  const longs = ahead.filter(({ kind }) => kind === 'long')
  switch (limiter.code) {
    case 'long-session': {
      const neededMinutes = Number(limiter.params.neededMinutes)
      const reaches = longs.find(({ minutes }) => minutes >= neededMinutes)
      if (reaches !== undefined)
        return {
          code: 'plan-reaches',
          params: { sport, minutes: reaches.minutes, on: reaches.date },
        }
      const longest = longs.reduce<EnduranceWorkout | undefined>(
        (most, each) =>
          most === undefined || each.minutes > most.minutes ? each : most,
        undefined
      )
      return longest === undefined
        ? { code: 'build-long-session', params: { sport, neededMinutes } }
        : {
            code: 'plan-longest',
            params: {
              sport,
              minutes: longest.minutes,
              on: longest.date,
              neededMinutes,
            },
          }
    }
    case 'threshold': {
      const next = ahead.find(({ kind }) => kind === 'hard')
      return next === undefined
        ? { code: 'hard-sessions', params: { sport } }
        : { code: 'next-hard-session', params: { sport, on: next.date } }
    }
    case 'durability': {
      const next = longs[0]
      return next === undefined
        ? { code: 'steady-long-sessions', params: { sport } }
        : { code: 'next-long-session', params: { sport, on: next.date } }
    }
    case 'consistency':
      break
  }
  const phase = phaseOn(plan, today)
  const weeks = (phase?.weeks ?? []).filter(
    ({ startsOn }) => startsOn > today
  ).length
  return {
    code: 'keep-weeks',
    params: { weeks, phase: String(limiter.params.phase) },
  }
}

const firstBy = (
  candidates: readonly Candidate[],
  better: (a: number, b: number) => boolean
): Judged | null =>
  candidates.reduce<Candidate | null>(
    (best, each) =>
      best === null || better(each.margin, best.margin) ? each : best,
    null
  )?.judged ?? null

/*
 * The Goal Event's Strong Point, the candidate furthest above what it
 * needs, and its Limiter, the one furthest below, each margin a share of
 * what is needed: the longest recent session, the Threshold against the
 * Target, durability as heart-rate drift over long sessions, and the Kept
 * Weeks of the current Phase. Only a candidate with evidence counts, and
 * nothing is judged before WEEKS_TO_JUDGE Weeks of the plan, a long session
 * with its drift and a range to judge the longest session against.
 */
const judgementOf = (
  input: ForecastInput,
  recent: readonly ForecastActivity[],
  judgedAgainst: {
    readonly long: {
      readonly longestMinutes: number
      readonly neededMinutes: number
    } | null
    readonly runMeters: number
    readonly ride: Ride
  }
): LimiterJudgement => {
  const { sport } = input.goalEvent
  const weeks = input.judgedWeeks?.length ?? 0
  const sessions = driftedSessions(recent, sport)
  if (
    weeks < WEEKS_TO_JUDGE ||
    sessions.length === 0 ||
    judgedAgainst.long === null
  )
    return {
      kind: 'waiting',
      params: {
        sport,
        weeks,
        weeksNeeded: WEEKS_TO_JUDGE,
        heartRate: sessions.length > 0 ? 1 : 0,
        range: judgedAgainst.long === null ? 0 : 1,
      },
    }
  const { longestMinutes, neededMinutes } = judgedAgainst.long
  const candidates = [
    {
      judged: {
        code: 'long-session' as const,
        params: { sport, longestMinutes, neededMinutes },
      },
      margin: neededMinutes > 0 ? longestMinutes / neededMinutes - 1 : 0,
    },
    thresholdCandidate(input, judgedAgainst.runMeters, judgedAgainst.ride),
    durabilityCandidate(sessions, sport),
    consistencyCandidate(input),
  ]
    .filter((each): each is Candidate => each !== null)
    .toSorted(
      (a, b) =>
        JUDGED_ORDER.indexOf(a.judged.code) -
        JUDGED_ORDER.indexOf(b.judged.code)
    )
  const limiter = firstBy(
    candidates.filter(({ margin }) => margin < 0),
    (a, b) => a < b
  )
  return {
    kind: 'judged',
    strongPoint: firstBy(
      candidates.filter(({ margin }) => margin >= 0),
      (a, b) => a > b
    ),
    limiter,
    help: limiter === null ? null : helpFor(limiter, input),
  }
}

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
  const recent = input.activities.filter(
    (activity) =>
      activity.sport === sport &&
      dayNumber(activity.on) <= now &&
      dayNumber(activity.on) > now - EFFORT_WINDOW_DAYS
  )
  const course = courseOf(goalEvent)
  const ride = rideOf(
    goalEvent.distanceMeters,
    course?.middleMeters,
    input.weightKilograms
  )
  const runMeters =
    goalEvent.distanceMeters + RUN_CLIMB_COST * (course?.middleMeters ?? 0)
  // With no range, there is no session long enough to judge against, so judging waits.
  const unjudged = judgementOf(input, recent, { long: null, runMeters, ride })
  if (daysToGo < 0)
    return noForecast(goalEvent, [reason('goal-event-passed')], [], unjudged)
  if (sport === 'running' && goalEvent.distanceMeters > ULTRA_FROM_METERS)
    return noForecast(
      goalEvent,
      [reason('beyond-model', { sport, mostMeters: ULTRA_METERS })],
      [],
      unjudged
    )
  const evidence = evidenceOf(input, recent, course?.middleMeters ?? 0)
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
  if (evidence.estimate === null)
    return noForecast(goalEvent, gaps, improvements, unjudged)
  const raced = racesOf(input)
  const estimate: Estimate = {
    ...evidence.estimate,
    seconds: evidence.estimate.seconds * (1 - raced.faster),
  }
  if (sport === 'cycling' && estimate.seconds > RIDE_MOST_SECONDS)
    return noForecast(
      goalEvent,
      [
        ...gaps,
        reason('beyond-model', { sport, mostHours: RIDE_MOST_SECONDS / 3600 }),
      ],
      improvements,
      unjudged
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
  // A run with no course is taken as flat, as before courses; a ride's could hide any climb.
  const courseUnknown = sport === 'cycling' && course === null
  if (courseUnknown) {
    gaps.push(reason('course-unknown'))
    improvements.push(reason('add-course'))
  }
  const courseTypeOnly = course !== null && course.courseType !== null
  if (courseTypeOnly) {
    gaps.push(reason('course-type-only', { courseType: course.courseType }))
    improvements.push(reason('add-climbing'))
  }
  // How much wider the range is for a band of climbing rather than one number.
  const bandShare =
    course === null || course.leastMeters === course.mostMeters
      ? 0
      : (() => {
          const least = evidenceOf(input, recent, course.leastMeters).estimate
          const most = evidenceOf(input, recent, course.mostMeters).estimate
          return least === null || most === null
            ? 0
            : (most.seconds - least.seconds) / (2 * evidence.estimate.seconds)
        })()
  const weightKilograms = input.weightKilograms ?? null
  // The Athlete's weight matters to a ride for its climbs, which a typical rider's only guesses.
  const weightUnknown =
    sport === 'cycling' &&
    course !== null &&
    course.mostMeters > 0 &&
    weightKilograms === null
  if (weightUnknown) {
    gaps.push(reason('weight-unknown'))
    improvements.push(reason('set-weight'))
  }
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

  // A race narrows it, since it shows how training turns into a result, but never below the least.
  const todayWidth =
    Math.max(
      WIDTH.least,
      WIDTH.least +
        (evidence.effortDays === 0
          ? WIDTH.noEfforts
          : evidence.effortDays < ENOUGH_EFFORT_DAYS
            ? WIDTH.fewEfforts
            : 0) +
        (evidence.freshThreshold ? 0 : WIDTH.oldThreshold) +
        WIDTH.perScaling * estimate.scaled +
        (raced.races > 0 ? WIDTH.raced : 0)
    ) + bandShare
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
    (followedShare !== null && !loosely ? 1 : 0) +
    (raced.races > 0 ? 1 : 0) -
    (weeksToGo > FAR_OFF_WEEKS ? 1 : 0)
  const scored: ForecastConfidence =
    score >= 4 ? 'high' : score >= 2 ? 'medium' : 'low'
  // An unknown course could hide any climb, a Threshold alone shows no effort, and Riegel's formula stops at its edges.
  const cap: ForecastConfidence =
    courseUnknown || evidence.effortDays === 0 || beyondRiegel
      ? 'low'
      : !longEnough || shortHistory || weightUnknown || courseTypeOnly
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
      ...(course === null
        ? []
        : [
            reason(
              'course',
              course.courseType === null
                ? {
                    sport,
                    meters: goalEvent.distanceMeters,
                    climbingMeters: course.middleMeters,
                  }
                : {
                    sport,
                    meters: goalEvent.distanceMeters,
                    courseType: course.courseType,
                    leastMeters: course.leastMeters,
                    mostMeters: course.mostMeters,
                  }
            ),
          ]),
      ...(sport === 'cycling' && weightKilograms !== null
        ? [reason('weight', { kilograms: weightKilograms })]
        : []),
      ...(raced.races === 0
        ? []
        : [
            reason('races', {
              sport,
              races: raced.races,
              faster: round(raced.faster, 3),
            }),
          ]),
      ...(planFollowed === null
        ? []
        : [reason('plan-followed', { ...planFollowed })]),
      reason('weeks-to-go', { weeks: weeksToGo }),
    ],
    gaps,
    improvements,
    judgement: judgementOf(input, recent, {
      long: { longestMinutes: evidence.longestMinutes, neededMinutes },
      runMeters,
      ride,
    }),
  }
}
