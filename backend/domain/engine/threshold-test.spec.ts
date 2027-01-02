import { describe, expect, it } from 'vitest'

import { history, input, interruption, THRESHOLDS } from './examples'
import type { MeasuredActivity, PlanInput } from './inputs'
import { planSeason } from './plan-season'
import { type ThresholdTestAsk, thresholdTests } from './threshold-test'

const plan = planSeason(input())
// A Sunday in Base, two days before its hard run.
const SUNDAY = '2027-01-10'

// The running Threshold was set in November, the cycling one last week.
const ask = (
  over: Partial<ThresholdTestAsk> = {},
  today = SUNDAY,
  activities: readonly MeasuredActivity[] = []
): ThresholdTestAsk => ({
  thresholds: {
    today,
    thresholds: THRESHOLDS.map((each) => ({
      ...each,
      setOn: each.sport === 'running' ? '2026-11-01' : '2027-01-03',
    })),
    activities,
  },
  readiness: 'ready',
  answered: [],
  offered: [],
  ...over,
})

const offered = (
  over: Partial<ThresholdTestAsk> = {},
  today = SUNDAY,
  planInput: PlanInput = input()
) =>
  thresholdTests(planInput, plan, ask(over, today)).map(
    ({ before, after }) => `${before.date} ${after.template}`
  )

describe('offering a Threshold Test', () => {
  it('offers a stale running Threshold’s test in place of a Base Week’s hard run, saying how old it is', () => {
    const [offer] = thresholdTests(input(), plan, ask())

    expect(offer?.before).toMatchObject({ date: '2027-01-12', kind: 'hard' })
    expect(offer?.after).toMatchObject({
      date: '2027-01-12',
      kind: 'hard',
      template: 'threshold-test-run',
      minutes: 55,
      main: { repeats: 3, work: { minutes: 10, targets: { pace: null } } },
    })
    expect(offer?.reasons).toEqual([
      {
        code: 'threshold-test',
        params: {
          sport: 'running',
          measure: 'pace',
          days: 70,
          on: '2027-01-12',
        },
      },
    ])
  })

  it('makes room in a Week planned to the Athlete’s hours by shortening its easy sessions five minutes at a time, its own Sport’s first, then the longest and earliest', () => {
    // The Week of the test holds 354 minutes, and the test is 6 minutes longer than the tempo run it replaces.
    const full = input({
      availability: { ...input().availability, hoursPerWeek: 354 / 60 },
    })
    const [offer] = thresholdTests(full, plan, ask())

    expect(offer?.after.date).toBe('2027-01-12')
    expect(
      offer?.room.map(({ from, to }) => [
        from.date,
        'minutes' in from ? from.minutes : null,
        'minutes' in to ? to.minutes : null,
        to.reasons.at(-1),
      ])
    ).toEqual(
      ['2027-01-13', '2027-01-16'].map((date) => [
        date,
        55,
        50,
        { code: 'room-for-test', params: { from: 55, on: '2027-01-12' } },
      ])
    )
  })

  it('offers none when recent runs or a hard test within 3% show where the Threshold is, or a Threshold Proposal came from them', () => {
    const run = (on: string): MeasuredActivity => ({
      id: `run-${on}`,
      on,
      sport: 'running',
      best20MinutePower: null,
      paceByHeartRate: [{ bpm: 170, seconds: 1200, metersPerSecond: 4.2 }],
    })
    const test: MeasuredActivity = {
      ...run('2027-01-02'),
      paceByHeartRate: null,
      thresholdTest: { metersPerSecond: 4.05, heartRate: 171 },
    }
    const offeredWith = (activities: readonly MeasuredActivity[]) =>
      thresholdTests(input(), plan, ask({}, SUNDAY, activities))

    expect(
      offeredWith(['2027-01-02', '2027-01-05', '2027-01-08'].map(run))
    ).toEqual([])
    expect(offeredWith([test])).toEqual([])
    expect(
      offered({
        answered: [{ sport: 'running', evidenceThrough: '2026-12-20' }],
      })
    ).toEqual([])
  })

  it('offers none in Peak, Taper or race week, while a Restriction covers any day up to the test, or on a morning Readiness says go easier', () => {
    const restricted = input({
      interruptions: [
        interruption({
          type: 'injury',
          startsOn: '2027-01-09',
          endsOn: '2027-01-11',
          restriction: 'easy-only',
        }),
      ],
    })

    // The Sundays before Peak and before the Taper, whose next 14 days hold no Base or Build.
    expect(offered({}, '2027-04-04')).toEqual([])
    expect(offered({}, '2027-04-18')).toEqual([])
    expect(offered({}, SUNDAY, restricted)).toEqual([])
    expect(offered({ readiness: 'go-easier' })).toEqual([])
  })

  it('offers none within six weeks of an earlier offer, and again after them', () => {
    expect(
      offered({ offered: [{ sport: 'running', on: '2026-12-01' }] })
    ).toEqual([])
    expect(
      offered({ offered: [{ sport: 'running', on: '2026-11-28' }] })
    ).toEqual(['2027-01-12 threshold-test-run'])
  })
})

describe('offering a test for a first threshold power', () => {
  const rider = (thresholdHeartRate: number | null) =>
    THRESHOLDS.map((each) => ({
      ...each,
      ...(each.sport === 'cycling'
        ? { thresholdPower: null, thresholdHeartRate }
        : {}),
      // Set last week, as an Athlete sets a threshold heart rate and leaves the power out.
      setOn: '2027-01-03',
    }))
  const ride = (best20MinutePower: number | null, on = '2026-12-31') => ({
    id: `ride-${on}`,
    on,
    sport: 'cycling' as const,
    best20MinutePower,
    paceByHeartRate: null,
  })
  // A season of riding alone, so its hard sessions are rides.
  const offeredFor = (
    activities: readonly MeasuredActivity[],
    thresholdHeartRate: number | null = 165
  ) => {
    const thresholds = rider(thresholdHeartRate)
    const riding = input({
      goalEvents: [],
      sports: ['cycling'],
      recentActivities: history(300, ['cycling']),
      thresholds,
    })
    return thresholdTests(
      riding,
      planSeason(riding),
      ask({ thresholds: { today: SUNDAY, thresholds, activities } })
    )
  }

  it('offers one after a single ride with power, saying there is no threshold power yet', () => {
    const [offer] = offeredFor([ride(180)])

    expect(offer?.after.template).toBe('threshold-test-ride')
    expect(offer?.reasons).toEqual([
      {
        code: 'threshold-test',
        params: {
          sport: 'cycling',
          measure: 'power',
          held: 'none',
          on: offer?.before.date,
        },
      },
    ])
  })

  it('offers none without a recent ride with power, or a threshold heart rate to show the test was hard', () => {
    expect(offeredFor([ride(null)])).toEqual([])
    expect(offeredFor([ride(180, '2026-11-20')])).toEqual([])
    expect(offeredFor([ride(180)], null)).toEqual([])
  })
})
