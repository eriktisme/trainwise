import type { Availability } from '@/domain/contexts/athletes'
import type { GoalEvent } from '@/domain/contexts/planning'
import type { Sport } from '@/domain/contexts/training'

import { between, type Random } from './random'

export interface Session {
  // 0 is Monday.
  readonly day: number
  // Hours after midnight where the athlete lives.
  readonly startHour: number
  readonly sport: Sport
  readonly name: string
  readonly minutes: number
  // A share of the Threshold: 0.7 is easy, 1 is threshold.
  readonly intensity: number
  /** The steps of a structured session, such as a planned Workout's warm-up and intervals, each a band of its own on a watch. */
  readonly steps?: readonly {
    readonly minutes: number
    readonly intensity: number
  }[]
}

export interface Body {
  readonly thresholdPaceSecondsPerKm: number
  readonly thresholdPowerWatts: number
  readonly thresholdHeartRate: number
  readonly maxHeartRate: number
  readonly restingHeartRate: number
  /** As the Provider holds it, which a ride's Forecast carries up its climbs. */
  readonly weightKilograms: number
  // Usual overnight HRV as RMSSD, in milliseconds; null for a device that records none.
  readonly hrvRmssd: number | null
  readonly sleepHours: number
  // The share of nights the watch is not worn, so no sleep or HRV is recorded.
  readonly unwornNights: number
}

/** A Goal Event of the roster, held a number of days after the day seeding starts. */
export interface SyntheticGoalEvent extends Omit<GoalEvent, 'id' | 'date'> {
  readonly inDays: number
}

export interface SyntheticAthlete {
  readonly key: 'two-event' | 'novice' | 'time-crunched' | 'rising'
  readonly description: string
  /** Where they live, so a fast-forwarded season's today, night and begun day are theirs. */
  readonly timeZone: string
  /** The share of planned sessions they do when a fast-forwarded season gives them a plan to follow. */
  readonly reliability: number
  /** At the season's start, which their Thresholds are set from. */
  readonly body: Body
  /** How much faster and stronger they are by the season's end, as a share; their Thresholds stay as set. */
  readonly gain?: number
  /** When they can train, as the golden scenarios in domain/engine give it, so their Season Plan can be drafted. */
  readonly availability: Availability
  /** Held as many days after the day seeding starts as in their golden scenario, except `rising`, which has none there. */
  readonly goalEvents: readonly SyntheticGoalEvent[]
  /** The first of two weeks off ill, counted from the season's first week. */
  readonly illFrom?: (weeks: number) => number
  readonly weekOf: (week: number, weeks: number, random: Random) => Session[]
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

const share = (hours: number, part: number): number =>
  Math.round(hours * 60 * part)

const twoEventIllFrom = (weeks: number): number => weeks - 12

const twoEvent: SyntheticAthlete = {
  key: 'two-event',
  description:
    'A 10 km race and a 180 km sportive about 10 weeks apart, on 6 to 9 hours a week, with two weeks off ill',
  timeZone: 'Europe/Amsterdam',
  reliability: 0.95,
  body: {
    thresholdPaceSecondsPerKm: 255,
    thresholdPowerWatts: 290,
    thresholdHeartRate: 174,
    maxHeartRate: 190,
    restingHeartRate: 46,
    weightKilograms: 74,
    hrvRmssd: 72,
    sleepHours: 7.4,
    unwornNights: 0.03,
  },
  availability: {
    hoursPerWeek: 7.5,
    preferredDays: [
      { day: 'tuesday', times: ['morning'] },
      { day: 'wednesday', times: ['evening'] },
      { day: 'thursday', times: ['morning'] },
      { day: 'friday', times: ['midday'] },
      { day: 'saturday', times: ['morning'] },
      { day: 'sunday', times: ['morning'] },
    ],
    doubleDays: ['wednesday'],
    gymAccess: true,
  },
  goalEvents: [
    {
      name: '10 km race',
      inDays: 153,
      sport: 'running',
      distanceMeters: 10_000,
      climbingMeters: null,
      courseType: null,
      priority: 'A',
      minimumTarget: { kind: 'time', seconds: 2700 },
      stretchTarget: { kind: 'time', seconds: 2580 },
    },
    // Months away, for a forecast as wide as it gets.
    {
      name: '180 km sportive',
      inDays: 223,
      sport: 'cycling',
      distanceMeters: 180_000,
      climbingMeters: null,
      courseType: null,
      priority: 'B',
      minimumTarget: { kind: 'finish' },
      stretchTarget: null,
    },
  ],
  illFrom: twoEventIllFrom,
  weekOf: (week, weeks) => {
    const illness = twoEventIllFrom(weeks)
    if (week === illness || week === illness + 1) return []
    const progress = week / Math.max(1, weeks - 1)
    const recovery = week % 3 === 2 || week === illness + 2
    // Kept inside 6.4 to 8.55, so day-to-day noise stays within 6 to 9 hours.
    const hours = clamp((6 + 3 * progress) * (recovery ? 0.85 : 1), 6.4, 8.55)
    const endurance = hours - 0.75
    return [
      {
        day: 1,
        startHour: 6,
        sport: 'running',
        name: 'Track intervals',
        minutes: share(endurance, 0.13),
        intensity: 0.95,
      },
      {
        day: 2,
        startHour: 19,
        sport: 'strength',
        name: 'Strength',
        minutes: 45,
        intensity: 0.65,
      },
      {
        day: 3,
        startHour: 6,
        sport: 'cycling',
        name: 'Tempo ride',
        minutes: share(endurance, 0.17),
        intensity: 0.82,
      },
      {
        day: 4,
        startHour: 12,
        sport: 'running',
        name: 'Easy run',
        minutes: share(endurance, 0.12),
        intensity: 0.7,
      },
      {
        day: 5,
        startHour: 9,
        sport: 'cycling',
        name: 'Long ride',
        minutes: share(endurance, 0.4),
        intensity: 0.65,
      },
      {
        day: 6,
        startHour: 10,
        sport: 'running',
        name: 'Long run',
        minutes: share(endurance, 0.18),
        intensity: 0.73,
      },
    ]
  },
}

const novice: SyntheticAthlete = {
  key: 'novice',
  description:
    'A first half marathon on 3 to 4 hours a week, running easy days too hard',
  timeZone: 'Europe/London',
  reliability: 0.9,
  body: {
    thresholdPaceSecondsPerKm: 345,
    thresholdPowerWatts: 170,
    thresholdHeartRate: 176,
    maxHeartRate: 195,
    restingHeartRate: 58,
    weightKilograms: 68,
    hrvRmssd: null,
    sleepHours: 7,
    unwornNights: 0.05,
  },
  availability: {
    hoursPerWeek: 3.5,
    preferredDays: [
      { day: 'tuesday', times: ['evening'] },
      { day: 'thursday', times: ['evening'] },
      { day: 'saturday', times: ['morning'] },
      { day: 'sunday', times: ['evening'] },
    ],
    doubleDays: [],
    gymAccess: false,
  },
  goalEvents: [
    {
      name: 'First half marathon',
      inDays: 104,
      sport: 'running',
      distanceMeters: 21_097,
      climbingMeters: null,
      courseType: null,
      priority: 'A',
      minimumTarget: { kind: 'finish' },
      stretchTarget: { kind: 'time', seconds: 7800 },
    },
  ],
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

const timeCrunched: SyntheticAthlete = {
  key: 'time-crunched',
  description:
    'Free time that changes every week, from 3 to 9 hours, missing about 1 in 4 sessions, towards a 10 km and a 100 km sportive',
  timeZone: 'America/New_York',
  reliability: 0.75,
  body: {
    thresholdPaceSecondsPerKm: 300,
    thresholdPowerWatts: 240,
    thresholdHeartRate: 172,
    maxHeartRate: 188,
    restingHeartRate: 52,
    weightKilograms: 80,
    hrvRmssd: 48,
    sleepHours: 6.6,
    unwornNights: 0.08,
  },
  availability: {
    hoursPerWeek: 4.5,
    preferredDays: [
      { day: 'monday', times: ['morning'] },
      { day: 'wednesday', times: ['morning'] },
      { day: 'thursday', times: ['midday'] },
      { day: 'saturday', times: ['morning'] },
      { day: 'sunday', times: ['morning'] },
    ],
    doubleDays: ['saturday'],
    gymAccess: true,
  },
  goalEvents: [
    {
      name: 'Local 10 km',
      inDays: 69,
      sport: 'running',
      distanceMeters: 10_000,
      climbingMeters: null,
      courseType: null,
      priority: 'C',
      minimumTarget: { kind: 'finish' },
      stretchTarget: null,
    },
    {
      name: '100 km sportive',
      inDays: 139,
      sport: 'cycling',
      distanceMeters: 100_000,
      // Its course, so its Forecast shows one known; the two-event sportive's stays unknown.
      climbingMeters: 1_200,
      courseType: null,
      priority: 'B',
      minimumTarget: { kind: 'finish' },
      stretchTarget: null,
    },
  ],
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

// Hard enough each week that this pattern's Activities show where the Threshold now is; once a seeded season follows its first plan's easier Weeks, they no longer do.
const rising: SyntheticAthlete = {
  key: 'rising',
  description:
    'A runner and rider getting 8% faster and stronger over the season, with a threshold run and a hard ride each week, racing a 10 km within the week and a half marathon in 12 weeks',
  timeZone: 'Australia/Sydney',
  reliability: 0.97,
  body: {
    thresholdPaceSecondsPerKm: 270,
    thresholdPowerWatts: 260,
    thresholdHeartRate: 175,
    maxHeartRate: 192,
    restingHeartRate: 50,
    weightKilograms: 63,
    hrvRmssd: 65,
    sleepHours: 7.6,
    unwornNights: 0.03,
  },
  gain: 0.08,
  availability: {
    hoursPerWeek: 6,
    preferredDays: [
      { day: 'tuesday', times: ['morning'] },
      { day: 'thursday', times: ['evening'] },
      { day: 'saturday', times: ['morning'] },
      { day: 'sunday', times: ['morning'] },
    ],
    doubleDays: [],
    gymAccess: false,
  },
  goalEvents: [
    // Within the week, so there is always a race week to build and test.
    {
      name: 'Club 10 km',
      inDays: 5,
      sport: 'running',
      distanceMeters: 10_000,
      climbingMeters: null,
      courseType: null,
      priority: 'B',
      minimumTarget: { kind: 'time', seconds: 2640 },
      stretchTarget: { kind: 'time', seconds: 2520 },
    },
    {
      name: 'Half marathon',
      inDays: 84,
      sport: 'running',
      distanceMeters: 21_097,
      climbingMeters: null,
      courseType: null,
      priority: 'A',
      minimumTarget: { kind: 'time', seconds: 6000 },
      stretchTarget: { kind: 'time', seconds: 5640 },
    },
  ],
  weekOf: () => [
    {
      day: 1,
      startHour: 6,
      sport: 'running',
      name: 'Threshold run',
      minutes: 40,
      intensity: 1,
    },
    {
      day: 3,
      startHour: 18,
      sport: 'cycling',
      name: 'Hard ride',
      minutes: 60,
      intensity: 1,
    },
    {
      day: 5,
      startHour: 8,
      sport: 'cycling',
      name: 'Long ride',
      minutes: 150,
      intensity: 0.68,
    },
    {
      day: 6,
      startHour: 9,
      sport: 'running',
      name: 'Long run',
      minutes: 75,
      intensity: 0.72,
    },
  ],
}

export const ROSTER: readonly SyntheticAthlete[] = [
  twoEvent,
  novice,
  timeCrunched,
  rising,
]

export const syntheticAthlete = (
  key: SyntheticAthlete['key']
): SyntheticAthlete => {
  const found = ROSTER.find((athlete) => athlete.key === key)
  if (found === undefined) throw new Error(`No ${key} on the roster.`)
  return found
}
