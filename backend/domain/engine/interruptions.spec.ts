import { describe, expect, it } from 'vitest'

import {
  codesOf,
  goalEvent,
  history,
  input,
  interruption,
  trainingOf,
  workoutsOf,
} from './examples'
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

  it('plans no Goal Event inside an Interruption, and names the trade-off so the Athlete can move or drop it', () => {
    const plan = planSeason(
      input({
        goalEvents: [goalEvent(), goalEvent({ id: 'ten', date: '2027-02-13' })],
        interruptions: [
          interruption({ type: 'injury', restriction: 'easy-only' }),
        ],
      })
    )

    expect(
      workoutsOf(plan).filter(
        (w) => w.kind === 'goal-event' && w.goalEventId === 'ten'
      )
    ).toEqual([])
    expect(plan.tradeOffs).toContainEqual({
      code: 'goal-event-during-interruption',
      params: { goalEvent: 'ten', interruption: 'time-off' },
    })
  })

  it('plans easy cycling for a runner who never rides, under no-running, and says why', () => {
    const plan = planSeason(
      input({
        recentActivities: history(300, ['running']),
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
      expect(workout.reasons).toContainEqual({
        code: 'cross-training',
        params: { sport: 'cycling' },
      })
    }
    expect(
      trainingOf(plan).filter(
        (w) => w.sport === 'cycling' && w.date < '2027-02-08'
      )
    ).toEqual([])
  })

  it('keeps easy sessions their usual length under easy-only, one a day even on a double day', () => {
    const plan = planSeason(
      input({
        availability: { ...input().availability, doubleDays: ['wednesday'] },
        interruptions: [
          interruption({ type: 'illness', restriction: 'easy-only' }),
        ],
      })
    )
    const during = trainingOf(plan).filter(between('2027-02-08', '2027-02-14'))
    const days = during.map((w) => w.date)

    expect(during.every((w) => w.kind === 'easy')).toBe(true)
    expect(during.some((w) => w.minutes > 45)).toBe(true)
    expect(new Set(days).size).toBe(days.length)
  })

  it('resumes training straight after busy time off, unless the Athlete asked to ease back in', () => {
    const restart = (easeBack: boolean) =>
      trainingOf(
        planSeason(
          input({ interruptions: [interruption({ type: 'busy', easeBack })] })
        )
      ).filter(between('2027-02-15', '2027-02-17'))
    const straight = restart(false)
    const eased = restart(true)

    expect(straight.some((w) => w.kind === 'hard')).toBe(true)
    expect(
      straight.some((w) => codesOf(w.reasons).includes('easy-restart'))
    ).toBe(false)
    expect(eased.length).toBeGreaterThan(0)
    expect(eased.filter((w) => w.kind === 'hard')).toEqual([])
    expect(
      eased.every((w) => codesOf(w.reasons).includes('easy-restart'))
    ).toBe(true)
  })

  it('restarts easy: no hard or long session for a week after an illness', () => {
    const plan = planSeason(
      input({
        interruptions: [interruption({ type: 'illness', restriction: null })],
      })
    )
    const restart = trainingOf(plan).filter(between('2027-02-15', '2027-02-21'))

    expect(restart.length).toBeGreaterThan(0)
    expect(
      restart.filter((w) => w.kind === 'hard' || w.kind === 'long')
    ).toEqual([])
    expect(
      restart.every((w) => codesOf(w.reasons).includes('easy-restart'))
    ).toBe(true)
  })
})
