import { describe, expect, it } from 'vitest'

import { planSeason, type SeasonPlan, type Workout } from '@/domain/engine'
import { codesOf, input, weeksOf } from '@/domain/engine/examples'

import { applyChanges, keyedChangesOf, type WorkoutChange } from './proposal'
import { keyedWorkoutsOf } from './workouts'

const plan = planSeason(input())
const TODAY = { date: '2027-01-04', done: false }

const workoutAt = (of: SeasonPlan, key: string): Workout => {
  const found = keyedWorkoutsOf(of).find((each) => each.key === key)
  if (found === undefined) throw new Error(`No Workout ${key}.`)
  return found.workout
}

const applied = (...args: Parameters<typeof applyChanges>): SeasonPlan => {
  const changed = applyChanges(...args)
  if (typeof changed === 'string') throw new Error(changed)
  return changed.plan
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

    // A new Workout takes a place after every one its day used, never the one just freed.
    const swapped = applied(
      twoRides,
      [
        { before: '2027-01-06/0', after: null },
        { before: null, after: { ...ride, date: '2027-01-06' } },
      ],
      TODAY
    )
    expect(
      keyedWorkoutsOf(swapped)
        .map(({ key }) => key)
        .filter((key) => key.startsWith('2027-01-06'))
    ).toEqual(['2027-01-06/1', '2027-01-06/2'])

    // A moved Workout that carried its key is found where it went.
    const move: WorkoutChange[] = [
      { before: '2027-01-06/1', after: { ...second, date: '2027-01-09' } },
    ]
    const moved = applyChanges(twoRides, move, TODAY)
    if (typeof moved === 'string') throw new Error(moved)
    expect(keyedChangesOf(moved, move)[0]?.after?.key).toBe('2027-01-09/1')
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

  it('reach today while nothing today is done, only to make it easier', () => {
    const hard = workoutAt(plan, '2027-01-05/0')
    if (hard.kind !== 'hard') throw new Error('Not a hard run.')
    const tuesday = { date: '2027-01-05', done: false }
    const shorter = [
      {
        before: '2027-01-05/0',
        after: { ...hard, minutes: hard.minutes - 10 },
      },
    ]
    const longer = [
      {
        before: '2027-01-05/0',
        after: { ...hard, minutes: hard.minutes + 10 },
      },
    ]

    expect(
      workoutAt(applied(plan, shorter, tuesday), '2027-01-05/0')
    ).toMatchObject({
      minutes: hard.minutes - 10,
    })
    expect(applyChanges(plan, shorter, { ...tuesday, done: true })).toBe(
      'day begun'
    )
    expect(applyChanges(plan, longer, tuesday)).toBe('day begun')
    // Shorter in place, yet of another kind than easy.
    expect(
      applyChanges(
        plan,
        [
          {
            before: '2027-01-05/0',
            after: { ...hard, kind: 'long', minutes: hard.minutes - 10 },
          },
        ],
        tuesday
      )
    ).toBe('day begun')
    // Lighter in all, yet a hard session takes its place.
    expect(
      applyChanges(
        plan,
        [
          { before: '2027-01-05/0', after: { ...hard, date: '2027-01-08' } },
          { before: null, after: { ...hard, minutes: hard.minutes - 10 } },
        ],
        tuesday
      )
    ).toBe('day begun')
    expect(
      applyChanges(plan, shorter, { date: '2027-01-06', done: false })
    ).toBe('day begun')
  })

  it('leave no Week saying what it held before them', () => {
    const lifter = planSeason(
      input({
        availability: {
          ...input().availability,
          preferredDays: (
            ['tuesday', 'wednesday', 'thursday', 'saturday'] as const
          ).map((day) => ({ day, times: ['morning'] })),
          gymAccess: true,
        },
      })
    )
    const weekOf = (of: SeasonPlan) =>
      weeksOf(of).find(({ startsOn }) => startsOn === '2027-03-08')
    // Wednesday is the day before Thursday's hard ride, so no day could take strength.
    expect(codesOf(weekOf(lifter)?.reasons ?? [])).toEqual([
      'progression',
      'strength-no-room',
    ])
    const easy = workoutAt(lifter, '2027-03-10/0')
    const hard = workoutAt(lifter, '2027-03-11/0')

    // The hard ride on Wednesday instead frees Thursday for strength.
    const swapped = applied(
      lifter,
      [
        { before: '2027-03-11/0', after: { ...hard, date: '2027-03-10' } },
        { before: '2027-03-10/0', after: { ...easy, date: '2027-03-11' } },
      ],
      TODAY
    )

    expect(codesOf(weekOf(swapped)?.reasons ?? [])).toEqual(['progression'])
    expect(weeksOf(swapped).filter((week) => week !== weekOf(swapped))).toEqual(
      weeksOf(lifter).filter((week) => week !== weekOf(lifter))
    )
  })
})
