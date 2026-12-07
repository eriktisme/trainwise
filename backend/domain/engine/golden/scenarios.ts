import type {
  PlanInput,
  RecentActivity,
  SportThresholds,
  Zone,
} from '@/domain/engine'
import {
  syntheticAthlete,
  type SyntheticAthlete,
} from '@/domain/simulation/roster'
import { simulateSeason } from '@/domain/simulation/season'

/*
 * The Synthetic Athletes' seasons as the engine sees them: their bodies become
 * Thresholds and Zones, a simulated month becomes their recent Training Load,
 * and each gets the Goal Events, Availability and Interruptions its roster
 * entry describes. All of it is made up.
 */

export const STARTS_ON = '2027-01-04'

const zones = (ceilings: readonly (number | null)[]): Zone[] =>
  ceilings.map((upTo) => ({ name: null, upTo }))

// Intervals.icu's default seven Zones.
const POWER_ZONES = zones([55, 75, 90, 105, 120, 150, null])
const PACE_ZONES = zones([77.5, 87.7, 94.3, 100, 103.4, 111.5, null])
const heartRateZones = (threshold: number): Zone[] =>
  zones(
    [0.81, 0.89, 0.93, 0.99, 1.02, 1.06]
      .map((share) => Math.round(threshold * share))
      .concat([null] as never[])
  )

const thresholdsOf = (athlete: SyntheticAthlete): SportThresholds[] => {
  const { body } = athlete
  return [
    {
      sport: 'running',
      thresholdPace: 1000 / body.thresholdPaceSecondsPerKm,
      thresholdPower: null,
      thresholdHeartRate: body.thresholdHeartRate,
      paceZones: PACE_ZONES,
      powerZones: [],
      heartRateZones: heartRateZones(body.thresholdHeartRate),
    },
    {
      sport: 'cycling',
      thresholdPace: null,
      thresholdPower: body.thresholdPowerWatts,
      thresholdHeartRate: body.thresholdHeartRate - 5,
      paceZones: [],
      powerZones: POWER_ZONES,
      heartRateZones: heartRateZones(body.thresholdHeartRate - 5),
    },
  ]
}

const recentOf = (athlete: SyntheticAthlete): RecentActivity[] =>
  simulateSeason(athlete, {
    seed: 'golden',
    endsOn: new Date(`${STARTS_ON}T00:00:00Z`),
    weeks: 6,
  }).map((activity) => ({
    on: activity.startedAt.toISOString().slice(0, 10),
    sport: activity.sport,
    trainingLoad: activity.trainingLoad,
  }))

const base = (key: SyntheticAthlete['key']) => {
  const athlete = syntheticAthlete(key)
  return {
    startsOn: STARTS_ON,
    thresholds: thresholdsOf(athlete),
    recentActivities: recentOf(athlete),
  }
}

const id = (n: number): string =>
  `0193a5d0-0000-7000-8000-${String(n).padStart(12, '0')}`

export const SCENARIOS: Readonly<Record<string, PlanInput>> = {
  // A 10 km race (A) and a 180 km sportive (B) ten weeks apart, gym once, two weeks off ill.
  'two-event': {
    ...base('two-event'),
    goalEvents: [
      {
        id: id(1),
        name: 'Summer 10 km',
        date: '2027-06-06',
        sport: 'running',
        distanceMeters: 10_000,
        priority: 'A',
        minimumTarget: { kind: 'time', seconds: 2700 },
        stretchTarget: { kind: 'time', seconds: 2580 },
      },
      {
        id: id(2),
        name: 'Late-summer sportive',
        date: '2027-08-15',
        sport: 'cycling',
        distanceMeters: 180_000,
        priority: 'B',
        minimumTarget: { kind: 'finish' },
        stretchTarget: null,
      },
    ],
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
    interruptions: [
      {
        id: id(11),
        type: 'illness',
        startsOn: '2027-03-15',
        endsOn: '2027-03-21',
        restriction: 'no-training',
      },
      {
        id: id(12),
        type: 'illness',
        startsOn: '2027-03-22',
        endsOn: '2027-03-28',
        restriction: 'easy-only',
      },
    ],
  },
  // A first half marathon on 3.5 hours a week, with a week's holiday.
  novice: {
    ...base('novice'),
    goalEvents: [
      {
        id: id(3),
        name: 'First half marathon',
        date: '2027-04-18',
        sport: 'running',
        distanceMeters: 21_097,
        priority: 'A',
        minimumTarget: { kind: 'finish' },
        stretchTarget: { kind: 'time', seconds: 7800 },
      },
    ],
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
    interruptions: [
      {
        id: id(13),
        type: 'holiday',
        startsOn: '2027-02-15',
        endsOn: '2027-02-21',
        restriction: null,
      },
    ],
  },
  // Little and changing time, a 100 km sportive (B) and a 10 km race (C), and a sore foot that rules out running.
  'time-crunched': {
    ...base('time-crunched'),
    goalEvents: [
      {
        id: id(4),
        name: 'Spring 10 km',
        date: '2027-03-14',
        sport: 'running',
        distanceMeters: 10_000,
        priority: 'C',
        minimumTarget: { kind: 'finish' },
        stretchTarget: null,
      },
      {
        id: id(5),
        name: 'Spring sportive',
        date: '2027-05-23',
        sport: 'cycling',
        distanceMeters: 100_000,
        priority: 'B',
        minimumTarget: { kind: 'finish' },
        stretchTarget: null,
      },
    ],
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
    interruptions: [
      {
        id: id(14),
        type: 'injury',
        startsOn: '2027-02-01',
        endsOn: '2027-02-14',
        restriction: 'no-running',
      },
    ],
  },
  // The two-event athlete aiming at a marathon and a 200 km ride eleven days later, both A.
  'two-a-events': {
    ...base('two-event'),
    goalEvents: [
      {
        id: id(6),
        name: 'Autumn marathon',
        date: '2027-04-25',
        sport: 'running',
        distanceMeters: 42_195,
        priority: 'A',
        minimumTarget: { kind: 'time', seconds: 12_600 },
        stretchTarget: { kind: 'time', seconds: 12_000 },
      },
      {
        id: id(7),
        name: 'Long ride',
        date: '2027-05-06',
        sport: 'cycling',
        distanceMeters: 200_000,
        priority: 'A',
        minimumTarget: { kind: 'finish' },
        stretchTarget: null,
      },
    ],
    availability: {
      hoursPerWeek: 9,
      preferredDays: [
        { day: 'monday', times: ['evening'] },
        { day: 'tuesday', times: ['morning'] },
        { day: 'wednesday', times: ['evening'] },
        { day: 'thursday', times: ['morning'] },
        { day: 'saturday', times: ['morning'] },
        { day: 'sunday', times: ['morning'] },
      ],
      doubleDays: ['tuesday', 'thursday'],
      gymAccess: true,
    },
    interruptions: [],
  },
}
