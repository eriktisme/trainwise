import type { ScenarioChange } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { changeOf, paramsOf, stepHours, stepShare, weeksToMiss } from './change'

describe('a what-if carried in a route', () => {
  it.each<ScenarioChange>([
    { kind: 'sport-hours', sport: 'running', hours: -1.5 },
    { kind: 'miss-week', weekOf: '2027-01-18' },
    {
      kind: 'goal-event-priority',
      goalEventId: '0193a5d0-0000-7000-8000-000000000001',
      priority: 'B',
    },
    { kind: 'another-strength' },
    { kind: 'less-volume', share: 0.8 },
    { kind: 'strength-focus', focus: 'lower body' },
  ])('comes back as the same what-if: $kind', (change) => {
    expect(changeOf(paramsOf(change))).toEqual(change)
  })

  it('names none for params the API would refuse, such as no change in hours', () => {
    expect(
      changeOf({ kind: 'sport-hours', sport: 'cycling', hours: '0' })
    ).toBeUndefined()
  })
})

describe('stepping a what-if', () => {
  it('skips no change at all', () => {
    expect(stepHours(0.5, -1, 8)).toBe(-0.5)
  })

  it('stops before it leaves under an hour a week', () => {
    expect(stepHours(-6.5, -1, 7.5)).toBeUndefined()
  })

  it('keeps a share on the steps the API takes, and within its bounds', () => {
    expect(stepShare(0.8, -1)).toBe(0.75)
    expect(stepShare(0.95, 1)).toBeUndefined()
  })
})

describe('the weeks a what-if may miss', () => {
  it('offers whole weeks still to come that hold no time off already', () => {
    expect(
      weeksToMiss(
        ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25'],
        [{ startsOn: '2027-01-16', endsOn: '2027-01-24' }],
        '2027-01-04'
      )
    ).toEqual(['2027-01-11', '2027-01-25'])
  })

  it('leaves out every week after time off with no end yet', () => {
    expect(
      weeksToMiss(
        ['2027-01-11', '2027-01-18'],
        [{ startsOn: '2027-01-15', endsOn: null }],
        '2027-01-05'
      )
    ).toEqual(['2027-01-11'])
  })
})
