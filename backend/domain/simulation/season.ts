import { v7 as uuidv7 } from 'uuid'

import {
  BEST_EFFORT_METERS,
  type NewActivity,
  POWER_CURVE_SECONDS,
} from '@/domain/contexts/training'
import type { ProviderWellnessDay } from '@/domain/contexts/wellness'
import { BANDS, RIEGEL_EXPONENT, type Workout } from '@/domain/engine'
import { dayIn } from '@/domain/platform/time-zone'

import { addDays, momentAt, mondayOf, wallClockOf } from './fast-forward/clock'
import { between, type Random, seededRandom } from './random'
import type { Body, Session, SyntheticAthlete } from './roster'
import { simulateWellness } from './wellness'

export interface SeasonOptions {
  readonly seed: string
  // Exclusive: no Activity starts at or after it.
  readonly endsOn: Date
  // Monday to Sunday, the last being the week of the last moment before `endsOn`.
  readonly weeks: number
  // The whole season's weeks when these only open it, as before a fast-forwarded season; `weeks` when absent.
  readonly ofWeeks?: number
}

// Drawn from the seeded source, so a reseed gives the same IDs and adds nothing.
const idFor = (startedAt: Date, random: Random): string =>
  uuidv7({
    msecs: startedAt.getTime(),
    random: Uint8Array.from({ length: 16 }, () => Math.floor(random() * 256)),
  })

const heartRateAt = (body: Body, intensity: number): number =>
  Math.round(body.thresholdHeartRate * (0.6 + 0.4 * intensity))

/*
 * Cardiac drift: over a long effort at an even pace, heart rate creeps up,
 * here by 8% an hour, about 14 beats at 175, near what Coyle and
 * Gonzalez-Alonso (2001) report from 10 to 60 minutes of steady exercise;
 * reasoning from the literature, not a measurement. An effort's heart rate is
 * its own 20 minutes in, as a 30-minute test sets the threshold heart rate
 * from its last 20 (Friel), so it starts a little lower and ends higher.
 */
const DRIFT_PER_HOUR = 0.08
const DRIFT_FROM_HOURS = 20 / 60
// How finely a run is cut into samples, so its drifting heart rate spreads over bands as a watch's would.
const SAMPLE_SECONDS = 60

type Bands = Map<number, { seconds: number; meters: number }>

/*
 * A run's or ride's heart-rate drift as measuring finds it, for an effort
 * held even after a 10-minute warm-up while heart rate creeps up as above:
 * each half's heart rate is its middle's, so the drift is how far the first
 * half's falls below the second's. Null with either half under 20 minutes,
 * as measuring leaves it.
 */
const heartRateDriftOf = (durationSeconds: number): number | null => {
  const counted = durationSeconds - 600
  if (counted / 2 < 20 * 60) return null
  const at = (seconds: number) =>
    1 + DRIFT_PER_HOUR * (seconds / 3600 - DRIFT_FROM_HOURS)
  const first = at(600 + counted / 4)
  const second = at(600 + (3 * counted) / 4)
  return Math.round((1 - first / second) * 1000) / 1000
}

// Adds a stretch run at one pace and effort, from `from` seconds into the run, to the band each minute of it falls in, as a watch groups heart rate, by 5 beats a minute.
const addStretch = (
  bands: Bands,
  body: Body,
  stretch: {
    readonly from: number
    readonly seconds: number
    readonly intensity: number
    readonly metersPerSecond: number
  }
) => {
  for (let done = 0; done < stretch.seconds; done += SAMPLE_SECONDS) {
    const seconds = Math.min(SAMPLE_SECONDS, stretch.seconds - done)
    const hours = (stretch.from + done + seconds / 2) / 3600
    const bpm =
      Math.round(
        (heartRateAt(body, stretch.intensity) *
          (1 + DRIFT_PER_HOUR * (hours - DRIFT_FROM_HOURS))) /
          5
      ) * 5
    const held = bands.get(bpm) ?? { seconds: 0, meters: 0 }
    bands.set(bpm, {
      seconds: held.seconds + seconds,
      meters: held.meters + stretch.metersPerSecond * seconds,
    })
  }
}

// A run's distance at each heart rate: a structured one's steps, warm-up, work, recovery and cool-down, each at its own effort and pace, its heart rate drifting up as it goes.
const stepBands = (
  session: Session,
  body: Body,
  durationSeconds: number,
  intensity: number
): Bands | null => {
  const { steps } = session
  if (steps === undefined) return null
  // Each step varies with the session's own draw, in time and in effort.
  const scale = durationSeconds / (session.minutes * 60)
  const drawn = intensity / session.intensity
  const bands: Bands = new Map()
  let from = 0
  for (const step of steps) {
    const effort = step.intensity * drawn
    const seconds = step.minutes * 60 * scale
    addStretch(bands, body, {
      from,
      seconds,
      intensity: effort,
      metersPerSecond: (effort * 1000) / body.thresholdPaceSecondsPerKm,
    })
    from += seconds
  }
  return bands
}

/*
 * A run's pace at each heart rate, as a watch records it: a structured one's
 * step bands, and any other one at its average pace after a 10-minute
 * warm-up, over the bands its drifting heart rate passes.
 */
const paceBands = (
  stepped: Bands | null,
  body: Body,
  durationSeconds: number,
  distanceMeters: number,
  intensity: number
) => {
  let bands = stepped
  if (bands === null) {
    const afterWarmUp = durationSeconds - 600
    if (afterWarmUp < 120) return null
    bands = new Map()
    addStretch(bands, body, {
      from: 600,
      seconds: afterWarmUp,
      intensity,
      metersPerSecond: distanceMeters / durationSeconds,
    })
  }
  // As measuring keeps them: a band holds at least 2 minutes.
  const paces = [...bands]
    .filter(([, { seconds }]) => seconds >= 120)
    .toSorted(([a], [b]) => a - b)
    .map(([bpm, { seconds, meters }]) => ({
      bpm,
      seconds: Math.round(seconds),
      metersPerSecond: Math.round((meters / seconds) * 1000) / 1000,
    }))
  return paces.length === 0 ? null : paces
}

/** What a device records of a session done with this body, drawn from `random`; Training Load is hours times intensity squared times 100, the scale Intervals.icu uses. */
export const recorded = (
  session: Session,
  body: Body,
  startedAt: Date,
  random: Random
): NewActivity => {
  const durationSeconds = Math.round(
    session.minutes * 60 * between(random, 0.95, 1.05)
  )
  const intensity = session.intensity * between(random, 0.98, 1.02)
  return measured(session, body, startedAt, random, durationSeconds, intensity)
}

// A shorter stretch of a run is a little faster, by Riegel's relation; a longer one was never covered.
const bestEffortsOf = (durationSeconds: number, distanceMeters: number) => {
  const efforts = BEST_EFFORT_METERS.filter(
    (meters) => meters <= distanceMeters
  ).map((meters) => ({
    meters,
    seconds: Math.round(
      durationSeconds * (meters / distanceMeters) ** RIEGEL_EXPONENT
    ),
  }))
  return efforts.length === 0 ? null : efforts
}

// Its 20 minutes match its best 20-minute power, a shorter time a little more and an hour about its average.
const powerCurveOf = (averagePower: number, durationSeconds: number) => {
  const curve = POWER_CURVE_SECONDS.filter(
    (seconds) => seconds <= durationSeconds
  ).map((seconds) => ({
    seconds,
    watts: Math.round(averagePower * 1.08 * (1200 / seconds) ** 0.07),
  }))
  return curve.length === 0 ? null : curve
}

// What a device records of a session lasting this long at this intensity; only its ID is drawn.
const measured = (
  session: Session,
  body: Body,
  startedAt: Date,
  random: Random,
  durationSeconds: number,
  intensity: number
): NewActivity => {
  const hours = durationSeconds / 3600
  const endurance = session.sport === 'running' || session.sport === 'cycling'
  const bands =
    session.sport === 'running'
      ? stepBands(session, body, durationSeconds, intensity)
      : null
  // A structured run covers what its steps do, so its bands add up to its whole distance.
  const distanceMeters =
    session.sport === 'running'
      ? Math.round(
          bands === null
            ? (durationSeconds / (body.thresholdPaceSecondsPerKm / intensity)) *
                1000
            : [...bands.values()].reduce((sum, { meters }) => sum + meters, 0)
        )
      : session.sport === 'cycling'
        ? Math.round(hours * (14 + 18 * intensity) * 1000)
        : null
  const averageHeartRate =
    endurance || session.sport === 'strength'
      ? heartRateAt(body, intensity)
      : null
  const averagePower =
    session.sport === 'cycling'
      ? Math.round(body.thresholdPowerWatts * intensity)
      : null
  return {
    id: idFor(startedAt, random),
    sport: session.sport,
    name: session.name,
    startedAt,
    durationSeconds,
    distanceMeters,
    averageHeartRate,
    averagePower,
    trainingLoad: Math.round(hours * intensity * intensity * 100),
    elevationGainMeters:
      distanceMeters === null ? null : Math.round(distanceMeters * 0.007),
    best20MinutePower:
      averagePower !== null && durationSeconds >= 1200
        ? Math.round(averagePower * 1.08)
        : null,
    paceByHeartRate:
      session.sport === 'running' && distanceMeters !== null
        ? // Worked out from the totals, with no draw of their own, so the same seed still gives the same season.
          paceBands(bands, body, durationSeconds, distanceMeters, intensity)
        : null,
    heartRateDrift:
      session.sport === 'running' || session.sport === 'cycling'
        ? heartRateDriftOf(durationSeconds)
        : null,
    // Empty for a run or ride with none, as measuring leaves it.
    bestEfforts:
      session.sport !== 'running'
        ? null
        : distanceMeters === null
          ? []
          : bestEffortsOf(durationSeconds, distanceMeters),
    powerCurve:
      session.sport !== 'cycling'
        ? null
        : averagePower === null
          ? []
          : powerCurveOf(averagePower, durationSeconds),
  }
}

/*
 * A race's effort, as a share of the Threshold. A run's threshold pace is
 * about what can be held for an hour, so its speed over another distance
 * follows Riegel's relation, the one the engine's Forecast scales a time by.
 * A ride's share is a rough one for its length; its speed comes from the
 * same 14 + 18 x intensity km/h as a training ride, not the engine's power
 * physics.
 */
const raceEffort = (
  { sport, distanceMeters }: RacedEvent,
  body: Body
): number =>
  sport === 'running'
    ? ((3600 * 1000) / body.thresholdPaceSecondsPerKm / distanceMeters) **
      (RIEGEL_EXPONENT - 1)
    : distanceMeters <= 100_000
      ? 0.8
      : 0.72

export interface RacedEvent {
  readonly name: string
  readonly sport: 'running' | 'cycling'
  readonly distanceMeters: number
}

/** What a device records of a Goal Event raced with this body: its whole distance at an even race effort, a run's heart rate drifting up through it. */
export const raced = (
  event: RacedEvent,
  body: Body,
  startedAt: Date,
  random: Random
): NewActivity => {
  const intensity = raceEffort(event, body) * between(random, 0.98, 1.02)
  const metersPerSecond =
    event.sport === 'running'
      ? (1000 / body.thresholdPaceSecondsPerKm) * intensity
      : ((14 + 18 * intensity) * 1000) / 3600
  const durationSeconds = Math.round(event.distanceMeters / metersPerSecond)
  const minutes = durationSeconds / 60
  const activity = measured(
    {
      day: 0,
      startHour: 0,
      sport: event.sport,
      name: event.name,
      minutes,
      intensity,
      steps: [{ minutes, intensity }],
    },
    body,
    startedAt,
    random,
    durationSeconds,
    intensity
  )
  // Marked a race, as the Athlete would mark it at the Provider.
  return { ...activity, race: true }
}

/** The body of one week, as fit as their gain has made them by then. */
export const bodyIn = (
  athlete: SyntheticAthlete,
  week: number,
  weeks: number
): Body => {
  const gained = 1 + ((athlete.gain ?? 0) * week) / Math.max(1, weeks - 1)
  return {
    ...athlete.body,
    thresholdPaceSecondsPerKm: athlete.body.thresholdPaceSecondsPerKm / gained,
    thresholdPowerWatts: athlete.body.thresholdPowerWatts * gained,
  }
}

// The steps of a planned run or ride, as a watch tells them apart.
export const stepsOf = (workout: Workout) => {
  if (
    workout.kind === 'goal-event' ||
    workout.kind === 'strength' ||
    workout.kind === 'mobility'
  )
    return undefined
  const { warmUp, main, coolDown } = workout
  const set =
    'repeats' in main
      ? Array.from({ length: main.repeats }, () =>
          main.recovery === null ? [main.work] : [main.work, main.recovery]
        ).flat()
      : [main]
  return [warmUp, ...set, coolDown].flatMap((step) =>
    step === null
      ? []
      : [{ minutes: step.minutes, intensity: BANDS[step.intensity].factor }]
  )
}

const STARTS: Readonly<Record<string, number>> = {
  morning: 7 * 60 + 30,
  midday: 12 * 60,
  evening: 18 * 60,
}

const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const

/**
 * The plan's Workouts before `today`, each done as reliably as the roster
 * says and recorded as the athlete's watch would, at the time of day their
 * Availability gives it, with the body of its week of a `weeks`-long season
 * that ends in the week of `today`. The same seed gives the same Activities.
 */
export const carriedOut = (
  athlete: SyntheticAthlete,
  workouts: readonly Workout[],
  {
    seed,
    today,
    weeks,
  }: { readonly seed: string; readonly today: string; readonly weeks: number }
): NewActivity[] => {
  const random = seededRandom(`${seed}:${athlete.key}:plan`)
  const lastMonday = Date.parse(`${mondayOf(today)}T00:00:00Z`)
  const slots = new Map<string, number>()
  const done: NewActivity[] = []
  for (const workout of workouts) {
    if (workout.date >= today || workout.kind === 'goal-event') continue
    const slot = slots.get(workout.date) ?? 0
    slots.set(workout.date, slot + 1)
    if (random() >= athlete.reliability) continue
    const weeksBack = Math.round(
      (lastMonday - Date.parse(`${mondayOf(workout.date)}T00:00:00Z`)) /
        (7 * 24 * 60 * 60 * 1000)
    )
    const weekday = WEEKDAYS[new Date(`${workout.date}T00:00:00Z`).getUTCDay()]
    const times =
      athlete.availability.preferredDays.find(({ day }) => day === weekday)
        ?.times ?? []
    const time = times[slot] ?? times.at(-1) ?? 'evening'
    const later = Math.max(0, slot - Math.max(0, times.length - 1))
    const startedAt = momentAt(
      workout.date,
      STARTS[time]! + 90 * later + Math.floor(random() * 30),
      athlete.timeZone
    )
    done.push(
      recorded(
        {
          day: 0,
          startHour: 0,
          sport: workout.sport,
          // As a watch names it, such as Tempo run.
          name: workout.template
            .replace(/-/gu, ' ')
            .replace(/^./u, (first) => first.toUpperCase()),
          minutes: workout.minutes,
          intensity: Math.sqrt(
            workout.trainingLoad / ((workout.minutes / 60) * 100)
          ),
          steps: stepsOf(workout),
        },
        bodyIn(athlete, weeks - 1 - weeksBack, weeks),
        startedAt,
        random
      )
    )
  }
  return done
}

export interface Season {
  readonly activities: NewActivity[]
  // Each morning from the first Monday, as a Provider would send it.
  readonly wellness: ProviderWellnessDay[]
}

// A source of its own, so a change to wellness never moves an Activity.
export const wellnessRandom = (seed: string, athlete: SyntheticAthlete) =>
  seededRandom(`${seed}:${athlete.key}:wellness`)

export const simulateSeason = (
  athlete: SyntheticAthlete,
  { seed, endsOn, weeks, ofWeeks = weeks }: SeasonOptions
): Season => {
  const random = seededRandom(`${seed}:${athlete.key}`)
  const { timeZone } = athlete
  // The weeks where the athlete lives, the last holding the last moment before `endsOn`, which is exclusive.
  const firstMonday = addDays(
    mondayOf(dayIn(new Date(endsOn.getTime() - 1), timeZone)),
    -7 * (weeks - 1)
  )
  const season: NewActivity[] = []
  for (let week = 0; week < weeks; week++) {
    const monday = addDays(firstMonday, 7 * week)
    const body = bodyIn(athlete, week, ofWeeks)
    for (const session of athlete.weekOf(week, ofWeeks, random)) {
      const startedAt = momentAt(
        addDays(monday, session.day),
        session.startHour * 60 + Math.floor(between(random, 0, 30)),
        timeZone
      )
      const activity = recorded(session, body, startedAt, random)
      if (startedAt < endsOn) season.push(activity)
    }
  }
  // On the athlete's wall clock, so each night follows the day they trained.
  const wellness = simulateWellness(
    athlete,
    season.map((activity) => ({
      ...activity,
      startedAt: new Date(wallClockOf(activity.startedAt, timeZone)),
    })),
    {
      firstDay: Date.parse(`${firstMonday}T00:00:00Z`),
      endsOn: new Date(wallClockOf(endsOn, timeZone)),
      weeks: ofWeeks,
      random: wellnessRandom(seed, athlete),
    }
  )
  return { activities: season, wellness }
}
