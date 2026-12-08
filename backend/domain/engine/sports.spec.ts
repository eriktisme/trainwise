import { describe, expect, it } from 'vitest'

import { codesOf, goalEvent, history, input, trainingOf } from './examples'
import type { PlanInput } from './inputs'
import { planSeason } from './plan-season'

const sportsPlanned = (overrides: Partial<PlanInput>) =>
  new Set(trainingOf(planSeason(input(overrides))).map((each) => each.sport))

const withGym = (gymAccess: boolean): Partial<PlanInput> => ({
  availability: { ...input().availability, gymAccess },
})

describe('the Chosen Sports', () => {
  it('plans only the endurance Sports the Athlete chose, whatever they trained before', () => {
    expect(
      sportsPlanned({
        recentActivities: history(300, ['running', 'cycling']),
        sports: ['running'],
      })
    ).toEqual(new Set(['running']))
  })

  it('plans a chosen Sport the Athlete has no history in', () => {
    expect(
      sportsPlanned({
        recentActivities: history(300, ['running']),
        sports: ['running', 'cycling'],
      })
    ).toEqual(new Set(['running', 'cycling']))
  })

  it('brings back a Sport left out when a Goal Event ahead is in it, and says so', () => {
    const ride = goalEvent({
      id: 'ride',
      date: '2027-08-01',
      sport: 'cycling',
      distanceMeters: 120_000,
      priority: 'B',
    })
    const plan = planSeason(
      input({
        goalEvents: [goalEvent(), ride],
        recentActivities: history(300, ['running']),
        sports: ['running'],
      })
    )

    expect(
      trainingOf(plan).some((workout) => workout.sport === 'cycling')
    ).toBe(true)
    expect(plan.tradeOffs).toContainEqual({
      code: 'goal-event-sport-added',
      params: { goalEvent: 'ride', sport: 'cycling' },
    })
  })

  it('plans strength only when chosen and the Athlete can get to a gym', () => {
    expect(
      sportsPlanned({ ...withGym(true), sports: ['running', 'strength'] })
    ).toContain('strength')
    expect(
      sportsPlanned({ ...withGym(true), sports: ['running'] })
    ).not.toContain('strength')
  })

  it('plans no strength without a gym, and says why', () => {
    const plan = planSeason(
      input({ ...withGym(false), sports: ['running', 'strength'] })
    )

    expect(
      trainingOf(plan).some((workout) => workout.sport === 'strength')
    ).toBe(false)
    expect(codesOf(plan.tradeOffs)).toContain('strength-needs-gym')
  })

  it('works the Sports out as before for an Athlete who never chose', () => {
    expect(
      sportsPlanned({
        ...withGym(true),
        recentActivities: history(300, ['running', 'cycling']),
      })
    ).toEqual(new Set(['running', 'cycling', 'strength']))
  })
})
