import { describe, expect, it } from 'vitest'

import { dayNumber, dayOf } from '../days'
import type { Pacing, PlanInput, RaceWeek } from '../index'
import { planSeason } from '../plan-season'
import { RACE_WEEK_DAYS, raceWeeks } from '../race-week'
import { workoutText } from '../render'
import { SCENARIOS } from './scenarios'

const clock = (seconds: number) => {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = String(seconds % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

const zoneText = (zone: { number: number } | null) =>
  zone === null ? '' : ` Z${zone.number}`

const pacingText = (pacing: Pacing): string[] => {
  const head = `  Pacing ${pacing.target}, ${pacing.by}`
  if (pacing.sport === 'cycling')
    return [
      `${head}: about ${clock(pacing.finishSeconds)}${pacing.beyondMinimumBand ? ', beyond the minimum Target’s band' : ''}`,
      ...pacing.hours.map(
        ({ fromHour, toHour, power, heartRate, zone }) =>
          `    hours ${fromHour}-${toHour}: at most ${power === null ? '' : `${power} W `}${heartRate === null ? '' : `${heartRate} bpm`}${zoneText(zone)}`
      ),
    ]
  const pace =
    pacing.secondsPerKm === null
      ? 'no pace'
      : `${clock(pacing.secondsPerKm)}/km`
  const heart =
    pacing.heartRate === null
      ? ''
      : ` ${pacing.heartRate.low}-${pacing.heartRate.high} bpm`
  const finish =
    pacing.finishSeconds === null
      ? ''
      : `, finish ${clock(pacing.finishSeconds)}`
  return [
    `${head}: ${pace}${heart}${zoneText(pacing.zone)}${finish}`,
    `    splits ${pacing.splits.map(({ meters, seconds }) => `${meters / 1000} km ${clock(seconds)}`).join(', ')}`,
  ]
}

const raceWeekText = (week: RaceWeek, today: string): string[] => [
  `Race Week of ${week.goalEventId}, ${week.priority} ${week.sport} on ${week.date}, seen from ${today}, ${week.daysToGo} days to go, about ${week.expectedMinutes} min`,
  ...(week.confirm === null
    ? []
    : [
        `  Confirm the race: pain ${week.confirm.pain} from ${week.confirm.reportedOn}, ${week.confirm.restriction}`,
      ]),
  ...week.pacing.flatMap(pacingText),
  '  Taper',
  ...week.taper.map(workoutText),
  '  Fuelling',
  ...week.fuelling.map(
    ({ code, when, params }) =>
      `    ${when} ${code}${
        Object.keys(params).length === 0
          ? ''
          : `(${Object.entries(params)
              .map(([k, v]) => `${k}=${v}`)
              .join(' ')})`
      }`
  ),
]

const twoEvent = SCENARIOS['two-event'] as PlanInput
const [tenKm, sportive] = twoEvent.goalEvents

// Pain reported two days before the 10 km, and the sportive with a minimum and a stretch time.
const CASES: Readonly<Record<string, PlanInput>> = {
  ...SCENARIOS,
  'pain-before-race': {
    ...twoEvent,
    painReports: [
      {
        id: 'sore-knee',
        reportedOn: dayOf(dayNumber(tenKm?.date ?? '') - 2),
        area: 'knee',
        severity: 'moderate',
        changesMovement: false,
      },
    ],
  },
  'timed-ride': {
    ...twoEvent,
    goalEvents: [
      ...(tenKm === undefined ? [] : [tenKm]),
      ...(sportive === undefined
        ? []
        : [
            {
              ...sportive,
              minimumTarget: { kind: 'time' as const, seconds: 7.5 * 3600 },
              stretchTarget: { kind: 'time' as const, seconds: 5.75 * 3600 },
            },
          ]),
    ],
  },
}

// Each A and B Goal Event's Race Week, seen from its first day.
const rendered = Object.entries(CASES).map(([key, input]) => {
  const plan = planSeason(input)
  const lines = input.goalEvents
    .map(({ date }) => dayOf(dayNumber(date) - RACE_WEEK_DAYS))
    .toSorted()
    .flatMap((today) =>
      raceWeeks(input, plan, today)
        .filter(({ daysToGo }) => daysToGo === RACE_WEEK_DAYS)
        .flatMap((week) => raceWeekText(week, today))
    )
  return [key, `${lines.join('\n')}\n`] as const
})

/*
 * Each Synthetic Athlete's Race Weeks. A changed rule fails here until a
 * reviewer approves it: run the specs with -u and read the diff.
 */
describe('the golden Race Weeks', () => {
  it.each(rendered)(
    'works out the %s season’s as approved',
    async (key, text) => {
      await expect(text).toMatchFileSnapshot(`./race-weeks/${key}.txt`)
    }
  )
})
