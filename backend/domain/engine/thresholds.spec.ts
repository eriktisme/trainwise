import { describe, expect, it } from 'vitest'

import { THRESHOLDS } from './examples'
import type { MeasuredActivity, ThresholdsInput } from './inputs'
import { likelyThresholds } from './thresholds'

// Threshold power 250 W, threshold pace 4 m/s at 170 beats a minute.
const input = (
  activities: readonly MeasuredActivity[],
  setOn: string | null = null
): ThresholdsInput => ({
  today: '2027-03-01',
  thresholds: THRESHOLDS.map((each) => ({ ...each, setOn })),
  activities,
})

const ride = (on: string, best20MinutePower: number): MeasuredActivity => ({
  id: `ride-${on}-${best20MinutePower}`,
  on,
  sport: 'cycling',
  best20MinutePower,
  paceByHeartRate: null,
})

const run = (on: string, metersPerSecond: number, seconds = 1200) => ({
  id: `run-${on}`,
  on,
  sport: 'running' as const,
  best20MinutePower: null,
  paceByHeartRate: [
    { bpm: 150, seconds: 1800, metersPerSecond: 3.2 },
    { bpm: 170, seconds, metersPerSecond },
  ],
})

describe('spotting a Threshold that moved', () => {
  it('proposes the third best day of several, with the Activities and Zones it moves', () => {
    const likely = likelyThresholds(
      input([
        ride('2027-02-10', 280),
        ride('2027-02-17', 290),
        ride('2027-02-24', 300),
        ride('2027-02-26', 200),
      ])
    )

    expect(likely).toMatchObject([
      {
        sport: 'cycling',
        measure: 'power',
        current: 250,
        likely: 266,
        confidence: 'moderate',
        evidence: [
          { on: '2027-02-24', estimate: 285 },
          { on: '2027-02-17', estimate: 276 },
          { on: '2027-02-10', estimate: 266 },
        ],
      },
    ])
    expect(likely[0]?.zones[1]).toEqual({
      name: 'Endurance',
      before: 188,
      after: 200,
    })
  })

  it('never moves a Threshold for one good day, however many Activities it holds', () => {
    const oneDay = [
      ride('2027-02-24', 320),
      ride('2027-02-24', 330),
      ride('2027-02-24', 340),
      ride('2027-02-10', 270),
      ride('2027-02-17', 250),
    ]

    expect(likelyThresholds(input(oneDay))).toEqual([])
  })

  it('counts only what was done since the Threshold was set, in the last six weeks', () => {
    const rides = [
      ride('2027-01-10', 300),
      ride('2027-02-10', 300),
      ride('2027-02-17', 300),
      ride('2027-02-24', 300),
    ]

    expect(likelyThresholds(input(rides, '2027-02-10'))).toEqual([])
    expect(likelyThresholds(input(rides, '2027-02-09'))).toHaveLength(1)
  })

  it('moves a run’s pace either way, from the pace held at the threshold heart rate', () => {
    const slower = [
      run('2027-02-08', 3.8),
      run('2027-02-15', 3.82),
      run('2027-02-22', 3.84),
      run('2027-02-24', 3.8, 300),
    ]

    expect(likelyThresholds(input(slower))).toMatchObject([
      { sport: 'running', measure: 'pace', current: 4, likely: 3.84 },
    ])
  })

  it('reads the pace at a threshold heart rate between two bands from both, by how much of each falls within 2.5 beats of it', () => {
    const at173 = input(
      ['2027-02-08', '2027-02-15', '2027-02-22'].map((on) => ({
        id: `run-${on}`,
        on,
        sport: 'running' as const,
        best20MinutePower: null,
        paceByHeartRate: [
          { bpm: 170, seconds: 900, metersPerSecond: 4 },
          { bpm: 175, seconds: 900, metersPerSecond: 4.4 },
        ],
      }))
    )

    expect(
      likelyThresholds({
        ...at173,
        thresholds: at173.thresholds.map((each) => ({
          ...each,
          thresholdHeartRate: each.sport === 'running' ? 173 : 165,
        })),
      })
    ).toMatchObject([{ sport: 'running', current: 4, likely: 4.24 }])
  })

  it('never moves a run’s pace slower from heart rate drifting up through a long even effort', () => {
    const drifting = ['2027-02-08', '2027-02-15', '2027-02-22'].map((on) => ({
      id: `run-${on}`,
      on,
      sport: 'running' as const,
      best20MinutePower: null,
      paceByHeartRate: [165, 170, 175].map((bpm) => ({
        bpm,
        seconds: 1200,
        metersPerSecond: 3.7,
      })),
    }))

    expect(likelyThresholds(input(drifting))).toEqual([])
  })

  it("takes a hard Threshold Test alone, a run's for pace and heart rate, and an easy one not at all", () => {
    const rideTest = {
      ...ride('2027-02-24', 300),
      thresholdTest: { metersPerSecond: null, heartRate: 168 },
    }
    const runTest = (heartRate: number) => ({
      id: `run-test-${heartRate}`,
      on: '2027-02-25',
      sport: 'running' as const,
      best20MinutePower: null,
      paceByHeartRate: null,
      thresholdTest: { metersPerSecond: 3.8, heartRate },
    })

    expect(likelyThresholds(input([rideTest, runTest(176)]))).toMatchObject([
      { sport: 'running', measure: 'pace', likely: 3.8, confidence: 'high' },
      { sport: 'running', measure: 'heart rate', current: 170, likely: 176 },
      {
        sport: 'cycling',
        likely: 285,
        evidence: [{ on: '2027-02-24', estimate: 285, test: true }],
      },
    ])
    expect(likelyThresholds(input([runTest(150)]))).toEqual([])
  })

  it('is highly sure once five days agree', () => {
    const days = ['02-01', '02-08', '02-15', '02-22', '03-01']

    const [likely] = likelyThresholds(
      input(days.map((day) => ride(`2027-${day}`, 290)))
    )

    expect(likely?.confidence).toBe('high')
  })
})

describe('a first threshold power', () => {
  const without = (activities: readonly MeasuredActivity[]) => {
    // Its settings changed after the rides, as when the Athlete sets a heart rate.
    const base = input(activities, '2027-02-27')
    return likelyThresholds({
      ...base,
      thresholds: base.thresholds.map((each) => ({
        ...each,
        thresholdPower: null,
      })),
    })
  }
  const test = (heartRate: number): MeasuredActivity => ({
    ...ride('2027-02-24', 300),
    thresholdTest: { metersPerSecond: 10, heartRate },
  })

  it('comes from a hard test alone, with the Zones it sets and nothing before them', () => {
    const [first, ...others] = without([test(162)])

    expect(others).toEqual([])
    expect(first).toMatchObject({
      sport: 'cycling',
      measure: 'power',
      current: null,
      likely: 285,
      confidence: 'high',
    })
    expect(first?.zones[1]).toEqual({
      name: 'Endurance',
      before: null,
      after: 214,
    })
  })

  it('never comes from ordinary rides, however many, or a test ridden easily or cut short', () => {
    const rides = ['2027-02-10', '2027-02-17', '2027-02-24'].map((on) =>
      ride(on, 300)
    )

    expect(without(rides)).toEqual([])
    expect(without([test(140)])).toEqual([])
    expect(without([{ ...test(162), thresholdTest: null }])).toEqual([])
  })
})
