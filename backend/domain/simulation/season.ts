import { v7 as uuidv7 } from 'uuid'

import type { NewActivity } from '@/domain/contexts/training'

import { between, type Random, seededRandom } from './random'
import type { Body, Session, SyntheticAthlete } from './roster'

const DAY = 24 * 60 * 60 * 1000

export interface SeasonOptions {
  /** The same seed, end and length give the same season, ID for ID. */
  readonly seed: string
  /** The moment the season stops: no Activity starts at or after it. */
  readonly endsOn: Date
  /** Whole weeks, Monday to Sunday, the last being the one `endsOn` is in. */
  readonly weeks: number
}

const mondayOf = (moment: Date): number => {
  const midnight = Date.UTC(
    moment.getUTCFullYear(),
    moment.getUTCMonth(),
    moment.getUTCDate()
  )
  return midnight - ((moment.getUTCDay() + 6) % 7) * DAY
}

/* A UUIDv7 from the start and the seeded source, so it repeats with them. */
const idFor = (startedAt: Date, random: Random): string =>
  uuidv7({
    msecs: startedAt.getTime(),
    random: Uint8Array.from({ length: 16 }, () => Math.floor(random() * 256)),
  })

/*
 * What a device would record for a session, from the Athlete's body: pace
 * and power follow intensity, heart rate rises with it, and Training Load is
 * hours times intensity squared times 100, the usual scale.
 */
const recorded = (
  session: Session,
  body: Body,
  startedAt: Date,
  random: Random
): NewActivity => {
  const durationSeconds = Math.round(
    session.minutes * 60 * between(random, 0.95, 1.05)
  )
  const hours = durationSeconds / 3600
  const intensity = session.intensity * between(random, 0.98, 1.02)
  const endurance = session.sport === 'running' || session.sport === 'cycling'
  const distanceMeters =
    session.sport === 'running'
      ? Math.round(
          (durationSeconds / (body.thresholdPaceSecondsPerKm / intensity)) *
            1000
        )
      : session.sport === 'cycling'
        ? Math.round(hours * (14 + 18 * intensity) * 1000)
        : null
  return {
    id: idFor(startedAt, random),
    sport: session.sport,
    name: session.name,
    startedAt,
    durationSeconds,
    distanceMeters,
    averageHeartRate:
      endurance || session.sport === 'strength'
        ? Math.round(body.thresholdHeartRate * (0.6 + 0.4 * intensity))
        : null,
    averagePower:
      session.sport === 'cycling'
        ? Math.round(body.thresholdPowerWatts * intensity)
        : null,
    trainingLoad: Math.round(hours * intensity * intensity * 100),
  }
}

/**
 * A season of Activities for a Synthetic Athlete, ending at `endsOn`. Pure:
 * the same options give the same Activities, IDs included, every time.
 */
export const simulateSeason = (
  athlete: SyntheticAthlete,
  { seed, endsOn, weeks }: SeasonOptions
): NewActivity[] => {
  const random = seededRandom(`${seed}:${athlete.key}`)
  const firstMonday = mondayOf(endsOn) - (weeks - 1) * 7 * DAY
  const season: NewActivity[] = []
  for (let week = 0; week < weeks; week++) {
    const monday = firstMonday + week * 7 * DAY
    for (const session of athlete.weekOf(week, weeks, random)) {
      const startedAt = new Date(
        monday +
          session.day * DAY +
          session.startHour * 60 * 60 * 1000 +
          Math.floor(between(random, 0, 30)) * 60 * 1000
      )
      const activity = recorded(session, athlete.body, startedAt, random)
      if (startedAt < endsOn) season.push(activity)
    }
  }
  return season
}
