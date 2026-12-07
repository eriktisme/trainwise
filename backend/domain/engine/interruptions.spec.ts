import { describe, expect, it } from 'vitest'

import { codesOf, input, interruption, trainingOf } from './examples'
import { planSeason } from './plan-season'

const between = (from: string, to: string) => (w: { date: string }) =>
  w.date >= from && w.date <= to

describe('Interruptions', () => {
  it('plans no Workout during time off', () => {
    const plan = planSeason(
      input({
        interruptions: [interruption({ type: 'illness', restriction: null })],
      })
    )

    expect(
      trainingOf(plan).filter(between('2027-02-08', '2027-02-14'))
    ).toEqual([])
    expect(
      trainingOf(plan).filter(between('2027-02-01', '2027-02-07')).length
    ).toBeGreaterThan(0)
  })

  it('plans nothing from the start of an Interruption until it is cleared, whatever it still allows', () => {
    const plan = planSeason(
      input({
        interruptions: [
          interruption({
            type: 'injury',
            startsOn: '2027-03-01',
            endsOn: null,
            restriction: 'easy-only',
          }),
        ],
      })
    )

    expect(trainingOf(plan).filter((w) => w.date >= '2027-03-01')).toEqual([])
    expect(codesOf(plan.tradeOffs)).toContain('until-cleared')
  })

  it('plans only easy cycling, of 45 minutes at most, without strength, under no-running', () => {
    const plan = planSeason(
      input({
        availability: { ...input().availability, gymAccess: true },
        interruptions: [
          interruption({ type: 'injury', restriction: 'no-running' }),
        ],
      })
    )
    const during = trainingOf(plan).filter(between('2027-02-08', '2027-02-14'))

    expect(during.length).toBeGreaterThan(0)
    for (const workout of during) {
      expect(workout).toMatchObject({ sport: 'cycling', kind: 'easy' })
      expect(workout.minutes).toBeLessThanOrEqual(45)
      expect(codesOf(workout.reasons)).toContain('restriction')
    }
  })

  it('follows the strictest of two Restrictions that overlap', () => {
    const plan = planSeason(
      input({
        interruptions: [
          interruption({
            id: 'foot',
            type: 'injury',
            restriction: 'no-running',
          }),
          interruption({
            id: 'cold',
            type: 'illness',
            startsOn: '2027-02-10',
            restriction: 'easy-only',
          }),
        ],
      })
    )
    const during = trainingOf(plan).filter(between('2027-02-10', '2027-02-14'))

    expect(during.length).toBeGreaterThan(0)
    expect(
      during.every((w) => w.sport === 'cycling' && w.kind === 'easy')
    ).toBe(true)
  })

  it('restarts easy: no hard session for a week after an illness', () => {
    const plan = planSeason(
      input({
        interruptions: [interruption({ type: 'illness', restriction: null })],
      })
    )
    const restart = trainingOf(plan).filter(between('2027-02-15', '2027-02-21'))

    expect(restart.length).toBeGreaterThan(0)
    expect(restart.filter((w) => w.kind === 'hard')).toEqual([])
    expect(
      restart.every((w) => codesOf(w.reasons).includes('easy-restart'))
    ).toBe(true)
  })
})
