import { describe, expect, it } from 'vitest'

import { dayNumber, dayOf } from './days'
import { goalEvent, input, interruption, THRESHOLDS } from './examples'
import type { GoalEvent, PlanInput } from './inputs'
import { planSeason } from './plan-season'
import { raceWeeks, type RidePacing } from './race-week'

const RACE = '2027-05-02'

const daysBefore = (days: number, date = RACE) => dayOf(dayNumber(date) - days)

const raceWeekOf = (
  event: Partial<GoalEvent>,
  overrides: Partial<PlanInput> = {}
) => {
  const planned = input({ goalEvents: [goalEvent(event)], ...overrides })
  return raceWeeks(planned, planSeason(planned), daysBefore(7))
}

const sportive = (seconds: number | null) =>
  raceWeekOf({
    sport: 'cycling',
    distanceMeters: 100_000,
    minimumTarget:
      seconds === null ? { kind: 'finish' } : { kind: 'time', seconds },
  })[0]?.pacing[0] as RidePacing

describe('Race Week', () => {
  it('comes for an A or B Goal Event from 7 days before it to the day itself', () => {
    const planned = input({
      goalEvents: [
        goalEvent(),
        goalEvent({ id: 'b', priority: 'B', date: '2027-03-14' }),
        goalEvent({ id: 'c', priority: 'C', date: '2027-03-28' }),
      ],
    })
    const plan = planSeason(planned)
    const seen = (today: string) =>
      raceWeeks(planned, plan, today).map(({ goalEventId }) => goalEventId)

    expect(seen(daysBefore(8))).toEqual([])
    expect(seen(daysBefore(7))).toEqual(['half'])
    expect(seen(RACE)).toEqual(['half'])
    expect(seen(daysBefore(-1))).toEqual([])
    expect(seen(daysBefore(7, '2027-03-14'))).toEqual(['b'])
    expect(seen(daysBefore(3, '2027-03-28'))).toEqual([])
  })

  it('never comes for a Goal Event the plan leaves out for time off', () => {
    expect(
      raceWeekOf(
        {},
        {
          interruptions: [
            interruption({ startsOn: daysBefore(2), endsOn: daysBefore(-2) }),
          ],
        }
      )
    ).toEqual([])
  })

  it('paces a time Target evenly, with the elapsed time every 5 km and at the finish', () => {
    const [week] = raceWeekOf({
      minimumTarget: { kind: 'time', seconds: 6300 },
    })

    expect(week?.pacing[0]).toMatchObject({
      by: 'target-time',
      secondsPerKm: 299,
      splits: [
        { meters: 5000, seconds: 1493 },
        { meters: 10_000, seconds: 2986 },
        { meters: 15_000, seconds: 4479 },
        { meters: 20_000, seconds: 5972 },
        { meters: 21_097, seconds: 6300 },
      ],
    })
  })

  it('paces a Goal Event without a time Target for finishing, at the Athlete’s easy and long run effort', () => {
    // 4 m/s at threshold is 4:10 a kilometre; the easy and long runs go at 78 to 87% of that speed.
    const [week] = raceWeekOf({})

    expect(week?.pacing).toMatchObject([
      {
        by: 'finishing',
        secondsPerKm: 303,
        heartRate: { low: 138, high: 151 },
      },
    ])
  })

  it('paces finishing by heart rate alone without a threshold pace', () => {
    const [week] = raceWeekOf(
      {},
      {
        thresholds: THRESHOLDS.map((each) => ({
          ...each,
          thresholdPace: null,
        })),
      }
    )

    expect(week?.pacing[0]).toMatchObject({
      secondsPerKm: null,
      splits: [],
      heartRate: { low: 138, high: 151 },
    })
  })

  it('holds a ride’s first hours back, and caps a longer ride lower', () => {
    const watts = (pacing: RidePacing) => pacing.hours.map(({ power }) => power)

    expect(watts(sportive(3 * 3600))).toEqual([163, 175, 188])
    expect(watts(sportive(5 * 3600))).toEqual([150, 163, 175, 175, 175])
    expect(sportive(null).finishSeconds).toBe(14_400)
  })

  it('asks for carbohydrate during only past an hour, and more the longer it takes', () => {
    const during = (seconds: number) =>
      raceWeekOf({ minimumTarget: { kind: 'time', seconds } })[0]
        ?.fuelling.filter(({ when }) => when === 'during')
        .map(({ code, params }) => ({ code, ...params }))

    expect(during(3000)).toEqual([])
    expect(during(6300)).toContainEqual(
      expect.objectContaining({ code: 'carbohydrate-during', gramsHigh: 60 })
    )
    expect(during(12_600)).toContainEqual(
      expect.objectContaining({ code: 'carbohydrate-during', gramsHigh: 90 })
    )
  })

  it('holds the rest of the Taper from today to the day before, without the Goal Event', () => {
    const [week] = raceWeekOf({})

    expect(week?.taper.length).toBeGreaterThan(0)
    expect(
      week?.taper.every(
        ({ kind, date }) =>
          kind !== 'goal-event' && date >= daysBefore(7) && date < RACE
      )
    ).toBe(true)
  })
})
