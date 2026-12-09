import { describe, expect, it } from 'vitest'

import { planSeason, type SeasonPlan, type Workout } from '@/domain/engine'
import { input } from '@/domain/engine/examples'

import { applyChanges } from './proposal'
import { keyedWorkoutsOf } from './workouts'

const plan = planSeason(input())
const TODAY = '2027-01-04'

const workoutAt = (of: SeasonPlan, key: string): Workout => {
  const found = keyedWorkoutsOf(of).find((each) => each.key === key)
  if (found === undefined) throw new Error(`No Workout ${key}.`)
  return found.workout
}

const applied = (...args: Parameters<typeof applyChanges>): SeasonPlan => {
  const changed = applyChanges(...args)
  if (typeof changed === 'string') throw new Error(changed)
  return changed
}

describe('changes to a Season Plan', () => {
  it('leave every Workout they do not touch with its key, and one changed on its own day in its place', () => {
    const ride = workoutAt(plan, '2027-01-07/0')
    // The Wednesday now has two rides, as /0 and /1.
    const twoRides = applied(
      plan,
      [{ before: '2027-01-07/0', after: { ...ride, date: '2027-01-06' } }],
      TODAY
    )
    const second = workoutAt(twoRides, '2027-01-06/1')

    const easy = workoutAt(twoRides, '2027-01-06/0')
    if (easy.kind === 'goal-event') throw new Error('Not an easy ride.')
    const shorter = applied(
      twoRides,
      [{ before: '2027-01-06/0', after: { ...easy, minutes: 20 } }],
      TODAY
    )
    const removed = applied(
      twoRides,
      [{ before: '2027-01-06/0', after: null }],
      TODAY
    )

    expect(workoutAt(shorter, '2027-01-06/0')).toMatchObject({ minutes: 20 })
    expect(workoutAt(shorter, '2027-01-06/1')).toMatchObject(second)
    expect(workoutAt(removed, '2027-01-06/1')).toMatchObject(second)
  })

  it('never reach past the plan’s last day, even in its last Week', () => {
    const ride = workoutAt(plan, '2027-01-07/0')
    const last = plan.phases.at(-1)
    if (last === undefined) throw new Error('The plan has no phases.')
    // A plan whose last Week ends before its Sunday, as one ending on a Goal Event does.
    const endsFriday: SeasonPlan = {
      ...plan,
      phases: [...plan.phases.slice(0, -1), { ...last, endsOn: '2027-05-07' }],
    }

    expect(
      applyChanges(
        endsFriday,
        [{ before: null, after: { ...ride, date: '2027-05-08' } }],
        TODAY
      )
    ).toBe('outside the plan')
  })
})
