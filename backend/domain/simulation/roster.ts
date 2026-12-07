import type { Sport } from '@/domain/contexts/training'

import { between, type Random } from './random'

/** A session a Synthetic Athlete does in a week, before day-to-day noise. */
export interface Session {
  /** 0 is Monday. */
  readonly day: number
  /** Hours after midnight UTC. */
  readonly startHour: number
  readonly sport: Sport
  readonly name: string
  readonly minutes: number
  /** As a share of the Threshold: 0.7 is easy, 1 is threshold. */
  readonly intensity: number
}

/** What a Synthetic Athlete's body can do, which sets their pace and power. */
export interface Body {
  readonly thresholdPaceSecondsPerKm: number
  readonly thresholdPowerWatts: number
  readonly thresholdHeartRate: number
}

export interface SyntheticAthlete {
  readonly key: 'two-event' | 'novice' | 'time-crunched'
  /** Who they are, in a few words, for a developer choosing one. */
  readonly description: string
  readonly body: Body
  /** The sessions of week `week` of a season of `weeks`. */
  readonly weekOf: (week: number, weeks: number, random: Random) => Session[]
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

/* Splits `hours` among sessions by their share, in whole minutes. */
const share = (hours: number, part: number): number =>
  Math.round(hours * 60 * part)

/*
 * Two Goal Events in two Sports, 13 days apart, after the season: a first
 * marathon as A and a 300 km ride as B. Builds from 7 to 11 hours a week,
 * gym twice, with an easier fourth week and two weeks off for surgery in the
 * build.
 */
const twoEvent: SyntheticAthlete = {
  key: 'two-event',
  description:
    'A first marathon and a 300 km ride 13 days apart, on 7 to 11 hours a week, with two weeks off for surgery',
  body: {
    thresholdPaceSecondsPerKm: 285,
    thresholdPowerWatts: 265,
    thresholdHeartRate: 168,
  },
  weekOf: (week, weeks) => {
    const surgery = weeks - 8
    if (week === surgery || week === surgery + 1) return []
    const progress = week / Math.max(1, weeks - 1)
    const recovery = week % 4 === 3 || week === surgery + 2
    // Kept inside 7.4 to 10.4, so day-to-day noise stays within 7 to 11 hours.
    const hours = clamp((7 + 4 * progress) * (recovery ? 0.8 : 1), 7.4, 10.4)
    const endurance = hours - 1.5
    return [
      {
        day: 0,
        startHour: 18,
        sport: 'running',
        name: 'Easy run',
        minutes: share(endurance, 0.12),
        intensity: 0.7,
      },
      {
        day: 1,
        startHour: 7,
        sport: 'strength',
        name: 'Strength',
        minutes: 45,
        intensity: 0.65,
      },
      {
        day: 2,
        startHour: 18,
        sport: 'running',
        name: 'Threshold intervals',
        minutes: share(endurance, 0.14),
        intensity: 0.92,
      },
      {
        day: 3,
        startHour: 18,
        sport: 'cycling',
        name: 'Endurance ride',
        minutes: share(endurance, 0.18),
        intensity: 0.68,
      },
      {
        day: 4,
        startHour: 7,
        sport: 'strength',
        name: 'Strength',
        minutes: 45,
        intensity: 0.65,
      },
      {
        day: 5,
        startHour: 8,
        sport: 'running',
        name: 'Long run',
        minutes: share(endurance, 0.22),
        intensity: 0.74,
      },
      {
        day: 6,
        startHour: 8,
        sport: 'cycling',
        name: 'Long ride',
        minutes: share(endurance, 0.34),
        intensity: 0.66,
      },
    ]
  },
}

/*
 * A beginner training for a first half marathon on 3 to 4 hours a week, who
 * runs their easy days too hard.
 */
const novice: SyntheticAthlete = {
  key: 'novice',
  description:
    'A first half marathon on 3 to 4 hours a week, running easy days too hard',
  body: {
    thresholdPaceSecondsPerKm: 345,
    thresholdPowerWatts: 170,
    thresholdHeartRate: 176,
  },
  weekOf: (week, weeks) => {
    const hours = clamp(3.2 + 0.6 * (week / Math.max(1, weeks - 1)), 3.2, 3.8)
    return [
      {
        day: 1,
        startHour: 18,
        sport: 'running',
        name: 'Easy run',
        minutes: share(hours, 0.25),
        intensity: 0.86,
      },
      {
        day: 3,
        startHour: 18,
        sport: 'running',
        name: 'Easy run',
        minutes: share(hours, 0.25),
        intensity: 0.86,
      },
      {
        day: 5,
        startHour: 9,
        sport: 'running',
        name: 'Long run',
        minutes: share(hours, 0.4),
        intensity: 0.8,
      },
      {
        day: 6,
        startHour: 19,
        sport: 'mobility',
        name: 'Mobility',
        minutes: share(hours, 0.1),
        intensity: 0.4,
      },
    ]
  },
}

/*
 * A busy athlete whose free time changes every week, from 3 to 9 hours, and
 * who misses about 1 in 4 sessions.
 */
const timeCrunched: SyntheticAthlete = {
  key: 'time-crunched',
  description:
    'Free time that changes every week, from 3 to 9 hours, missing about 1 in 4 sessions',
  body: {
    thresholdPaceSecondsPerKm: 300,
    thresholdPowerWatts: 240,
    thresholdHeartRate: 172,
  },
  weekOf: (_week, _weeks, random) => {
    const hours = between(random, 3, 9)
    const sessions: Session[] = [
      {
        day: 0,
        startHour: 6,
        sport: 'running',
        name: 'Easy run',
        minutes: share(hours, 0.15),
        intensity: 0.72,
      },
      {
        day: 2,
        startHour: 6,
        sport: 'cycling',
        name: 'Sweet spot ride',
        minutes: share(hours, 0.2),
        intensity: 0.88,
      },
      {
        day: 3,
        startHour: 12,
        sport: 'strength',
        name: 'Strength',
        minutes: share(hours, 0.1),
        intensity: 0.65,
      },
      {
        day: 5,
        startHour: 7,
        sport: 'cycling',
        name: 'Long ride',
        minutes: share(hours, 0.35),
        intensity: 0.68,
      },
      {
        day: 6,
        startHour: 8,
        sport: 'running',
        name: 'Long run',
        minutes: share(hours, 0.2),
        intensity: 0.74,
      },
    ]
    return sessions.filter(() => random() >= 0.25)
  },
}

/** The Synthetic Athletes every local environment has. */
export const ROSTER: readonly SyntheticAthlete[] = [
  twoEvent,
  novice,
  timeCrunched,
]

/** The Synthetic Athlete on the roster under `key`. */
export const syntheticAthlete = (
  key: SyntheticAthlete['key']
): SyntheticAthlete => {
  const found = ROSTER.find((athlete) => athlete.key === key)
  if (found === undefined) throw new Error(`No ${key} on the roster.`)
  return found
}
