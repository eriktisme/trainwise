import { describe, expect, it } from 'vitest'

import type { Phase, ResultRange } from '@/domain/engine'

import { phaseForecastOf } from './phase-forecast'

// A Build from 2027-03-01 towards the marathon, after a Base towards it.
const PHASES: Phase[] = [
  {
    kind: 'base',
    startsOn: '2027-02-01',
    endsOn: '2027-02-28',
    weeks: [],
    reasons: [{ code: 'worked-back-from', params: { goalEvent: 'marathon' } }],
  },
  {
    kind: 'build',
    startsOn: '2027-03-01',
    endsOn: '2027-04-04',
    weeks: [],
    reasons: [{ code: 'worked-back-from', params: { goalEvent: 'marathon' } }],
  },
]
const TODAY = '2027-03-24'

// About 3:30, give or take 3%.
const around = (likelySeconds: number): ResultRange => ({
  fastestSeconds: Math.round(likelySeconds * 0.97),
  likelySeconds,
  slowestSeconds: Math.round(likelySeconds * 1.03),
})

const week = (weekOf: string, likelySeconds: number) => ({
  weekOf,
  today: around(likelySeconds),
  onTheDay: around(likelySeconds),
})

const movedFrom = (likelySeconds: number) =>
  phaseForecastOf(PHASES, TODAY, 'marathon', [
    week('2027-02-15', 13_000),
    week('2027-02-22', likelySeconds),
    week('2027-03-08', 12_600),
    week('2027-03-22', 12_600),
  ])

describe("how the current Phase moved a Goal Event's Forecast", () => {
  it('compares the latest with the last week before the Phase began', () => {
    expect(movedFrom(13_200)).toMatchObject({
      kind: 'build',
      startsOn: '2027-03-01',
      anchor: true,
      since: { weekOf: '2027-02-22' },
      today: 'improved',
      onTheDay: 'improved',
    })
    expect(movedFrom(12_000)).toMatchObject({
      today: 'slipped',
      onTheDay: 'slipped',
    })
  })

  it('says a move inside either range held, never a gain it cannot show', () => {
    // 12,800 s down to 12,600 s is 1.6%, inside the 3% either side.
    expect(movedFrom(12_800)).toMatchObject({
      today: 'held',
      onTheDay: 'held',
    })
  })

  it('starts from the first week kept in the Phase for an Athlete who joined during it', () => {
    const joined = phaseForecastOf(PHASES, TODAY, 'ten-k', [
      week('2027-03-08', 13_200),
      week('2027-03-22', 12_600),
    ])

    expect(joined).toMatchObject({
      anchor: false,
      since: { weekOf: '2027-03-08' },
      onTheDay: 'improved',
    })
  })

  it('compares the week a Phase began mid-week with the week before, as after approving a Draft on a Thursday', () => {
    const midWeek = PHASES.map((phase) =>
      phase.kind === 'build'
        ? { ...phase, startsOn: '2027-03-04' }
        : { ...phase, endsOn: '2027-03-03' }
    )

    expect(
      phaseForecastOf(midWeek, '2027-03-06', 'marathon', [
        week('2027-02-22', 13_200),
        week('2027-03-01', 12_600),
      ])
    ).toMatchObject({
      startsOn: '2027-03-04',
      since: { weekOf: '2027-02-22' },
      today: 'improved',
    })
  })

  it('has nothing to compare in the first week a Forecast was kept', () => {
    expect(
      phaseForecastOf(PHASES, TODAY, 'marathon', [week('2027-03-22', 12_600)])
    ).toMatchObject({ since: null, today: null, onTheDay: null })
  })
})
