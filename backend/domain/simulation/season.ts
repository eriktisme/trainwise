import { v7 as uuidv7 } from 'uuid'

import type { NewActivity } from '@/domain/contexts/training'
import type { ProviderWellnessDay } from '@/domain/contexts/wellness'
import { RIEGEL_EXPONENT } from '@/domain/engine'

import { between, type Random, seededRandom } from './random'
import type { Body, Session, SyntheticAthlete } from './roster'
import { simulateWellness } from './wellness'

const DAY = 24 * 60 * 60 * 1000

export interface SeasonOptions {
  readonly seed: string
  // Exclusive: no Activity starts at or after it.
  readonly endsOn: Date
  // Monday to Sunday, the last being the week `endsOn` is in.
  readonly weeks: number
  // The whole season's weeks when these only open it, as before a fast-forwarded season; `weeks` when absent.
  readonly ofWeeks?: number
}

const mondayOf = (moment: Date): number => {
  const midnight = Date.UTC(
    moment.getUTCFullYear(),
    moment.getUTCMonth(),
    moment.getUTCDate()
  )
  return midnight - ((moment.getUTCDay() + 6) % 7) * DAY
}

// Drawn from the seeded source, so a reseed gives the same IDs and adds nothing.
const idFor = (startedAt: Date, random: Random): string =>
  uuidv7({
    msecs: startedAt.getTime(),
    random: Uint8Array.from({ length: 16 }, () => Math.floor(random() * 256)),
  })

const heartRateAt = (body: Body, intensity: number): number =>
  Math.round(body.thresholdHeartRate * (0.6 + 0.4 * intensity))

// As a watch groups heart rate, by 5 beats a minute.
const bpmAt = (body: Body, intensity: number): number =>
  Math.round(heartRateAt(body, intensity) / 5) * 5

// A run's distance at each heart rate: a structured one's steps, warm-up, work, recovery and cool-down, each at its own effort and pace, steps alike in one band.
const stepBands = (
  session: Session,
  body: Body,
  durationSeconds: number,
  intensity: number
) => {
  const { steps } = session
  if (steps === undefined) return null
  // Each step drifts with the session's own draw, in time and in effort.
  const scale = durationSeconds / (session.minutes * 60)
  const drift = intensity / session.intensity
  const bands = new Map<number, { seconds: number; meters: number }>()
  for (const step of steps) {
    const effort = step.intensity * drift
    const seconds = step.minutes * 60 * scale
    const bpm = bpmAt(body, effort)
    const held = bands.get(bpm) ?? { seconds: 0, meters: 0 }
    bands.set(bpm, {
      seconds: held.seconds + seconds,
      meters:
        held.meters +
        (seconds * effort * 1000) / body.thresholdPaceSecondsPerKm,
    })
  }
  return [...bands]
}

/*
 * A run's pace at each heart rate, as a watch records it: a structured one's
 * step bands, and any other one band after a 10-minute warm-up, at its
 * average.
 */
const paceBands = (
  bands: ReturnType<typeof stepBands>,
  body: Body,
  durationSeconds: number,
  distanceMeters: number,
  intensity: number
) => {
  if (bands === null) {
    const afterWarmUp = durationSeconds - 600
    return afterWarmUp >= 120
      ? [
          {
            bpm: bpmAt(body, intensity),
            seconds: afterWarmUp,
            metersPerSecond:
              Math.round((distanceMeters / durationSeconds) * 1000) / 1000,
          },
        ]
      : null
  }
  return bands.map(([bpm, { seconds, meters }]) => ({
    bpm,
    seconds: Math.round(seconds),
    metersPerSecond: Math.round((meters / seconds) * 1000) / 1000,
  }))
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
            : bands.reduce((sum, [, { meters }]) => sum + meters, 0)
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

/** What a device records of a Goal Event raced with this body: its whole distance at an even race effort, one pace band for a run. */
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
  const firstMonday = mondayOf(endsOn) - (weeks - 1) * 7 * DAY
  const season: NewActivity[] = []
  for (let week = 0; week < weeks; week++) {
    const monday = firstMonday + week * 7 * DAY
    const body = bodyIn(athlete, week, ofWeeks)
    for (const session of athlete.weekOf(week, ofWeeks, random)) {
      const startedAt = new Date(
        monday +
          session.day * DAY +
          session.startHour * 60 * 60 * 1000 +
          Math.floor(between(random, 0, 30)) * 60 * 1000
      )
      const activity = recorded(session, body, startedAt, random)
      if (startedAt < endsOn) season.push(activity)
    }
  }
  const wellness = simulateWellness(athlete, season, {
    firstDay: firstMonday,
    endsOn,
    weeks: ofWeeks,
    random: wellnessRandom(seed, athlete),
  })
  return { activities: season, wellness }
}
