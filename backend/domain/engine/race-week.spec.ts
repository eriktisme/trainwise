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
  it('comes for an A Goal Event from 7 days before it to the day itself, never for a C', () => {
    const planned = input({
      goalEvents: [
        goalEvent(),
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
    expect(seen(daysBefore(3, '2027-03-28'))).toEqual([])
  })

  it('never comes for a Goal Event inside time off added since the plan was approved', () => {
    const planned = input()
    const ill = input({
      interruptions: [
        interruption({
          type: 'illness',
          startsOn: daysBefore(2),
          endsOn: daysBefore(-2),
        }),
      ],
    })

    expect(raceWeeks(planned, planSeason(planned), daysBefore(7))).not.toEqual(
      []
    )
    expect(raceWeeks(ill, planSeason(planned), daysBefore(7))).toEqual([])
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

    expect(watts(sportive(3 * 3600))).toEqual([188, 200, 213])
    expect(watts(sportive(5 * 3600))).toEqual([175, 188, 200])
    expect(sportive(null).finishSeconds).toBe(14_400)
  })

  it('asks to confirm a race inside a Pain Report’s Restriction, with no stretch pacing', () => {
    const [week] = raceWeekOf(
      { stretchTarget: { kind: 'time', seconds: 6000 } },
      {
        painReports: [
          {
            id: 'knee',
            reportedOn: daysBefore(2),
            area: 'knee',
            severity: 'moderate',
            changesMovement: false,
          },
        ],
      }
    )

    expect(week?.confirm).toEqual({
      pain: 'knee',
      reportedOn: daysBefore(2),
      restriction: 'no-running',
    })
    expect(week?.pacing.map(({ target }) => target)).toEqual(['minimum'])
  })

  it('asks about the strictest pain, so a worse report the next day asks again', () => {
    const knee = {
      area: 'knee',
      changesMovement: false,
    } as const
    const [week] = raceWeekOf(
      {},
      {
        painReports: [
          {
            ...knee,
            id: 'sore',
            reportedOn: daysBefore(3),
            severity: 'moderate',
          },
          {
            ...knee,
            id: 'worse',
            reportedOn: daysBefore(2),
            severity: 'severe',
          },
        ],
      }
    )

    expect(week?.confirm).toEqual({
      pain: 'worse',
      reportedOn: daysBefore(2),
      restriction: 'no-training',
    })
  })

  it('waits for the approved plan when the race has moved', () => {
    const planned = input()
    const moved = input({ goalEvents: [goalEvent({ date: daysBefore(3) })] })

    expect(raceWeeks(moved, planSeason(planned), daysBefore(7))).toEqual([])
  })

  it('leaves an earlier race’s Recovery out of the Taper, and keeps a C race in it', () => {
    const planned = input({
      goalEvents: [
        goalEvent(),
        goalEvent({ id: 'ten', date: daysBefore(14), distanceMeters: 10_000 }),
        goalEvent({ id: 'c', priority: 'C', date: daysBefore(2) }),
      ],
    })
    const plan = planSeason(planned)
    const recovery = plan.phases
      .filter(({ kind }) => kind === 'recovery')
      .flatMap(({ weeks }) => weeks.flatMap(({ workouts }) => workouts))
    const [week] = raceWeeks(planned, plan, daysBefore(7))

    expect(
      recovery.some(({ date }) => date >= daysBefore(7) && date < RACE)
    ).toBe(true)
    expect(week?.taper.filter((w) => recovery.includes(w))).toEqual([])
    expect(week?.taper.map(({ kind }) => kind)).toContain('goal-event')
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
})
