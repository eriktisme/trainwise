import type { GoalEvent } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { EMPTY_INPUT, inputOf, RUN_DISTANCES } from './form'
import {
  type GoalEventFormDeps,
  goalEventFormReducer,
  startGoalEventForm,
} from './form-state'

const TODAY = '2027-01-10'

const filled = {
  ...EMPTY_INPUT,
  name: 'Autumn half marathon',
  date: '2027-10-04',
  distance: '21.1',
}

const formFor = (deps: Partial<GoalEventFormDeps> = {}) => {
  const saved: unknown[] = []
  let made = 0
  const reduce = goalEventFormReducer({
    event: null,
    others: 0,
    today: () => TODAY,
    newId: () => {
      made += 1
      return `id-${made}`
    },
    save: (command) => saved.push(command),
    done: () => {},
    ...deps,
  })
  return { reduce, saved }
}

describe('the goal event form', () => {
  it('saves a new Goal Event once, however often Save is tapped', () => {
    const { reduce, saved } = formFor()

    const once = reduce(startGoalEventForm(filled), { type: 'save' })
    reduce(once, { type: 'save' })

    expect(saved).toEqual([
      expect.objectContaining({
        name: 'addGoalEvent',
        payload: expect.objectContaining({ name: 'Autumn half marathon' }),
      }),
    ])
  })

  it('saves nothing and names the problem while a field is wrong, then clears it as it is retyped', () => {
    const { reduce, saved } = formFor()

    const refused = reduce(startGoalEventForm({ ...filled, distance: '' }), {
      type: 'save',
    })
    const retyped = reduce(refused, {
      type: 'edit',
      change: { distance: '2' },
    })

    expect(saved).toEqual([])
    expect(Object.keys(refused.problems)).toEqual(['distance'])
    expect(retyped.problems).toEqual({})
  })

  it('saves a marathon chosen from the presets at its exact length, over what was typed', () => {
    const { reduce, saved } = formFor()
    const marathon = RUN_DISTANCES.find(({ label }) => label === 'Marathon')

    const typed = reduce(startGoalEventForm(filled), {
      type: 'edit',
      change: { distance: '42.2' },
    })
    const chosen = reduce(typed, {
      type: 'preset',
      distance: marathon?.distance ?? '',
    })
    reduce(chosen, { type: 'save' })

    expect(saved).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({ distanceMeters: 42_195 }),
      }),
    ])
  })

  it('chooses the day the calendar opens on, so that day can be kept in one step', () => {
    const { reduce } = formFor()

    const refused = reduce(startGoalEventForm({ ...filled, date: null }), {
      type: 'save',
    })
    const opened = reduce(refused, { type: 'pick' })
    const closed = reduce(opened, { type: 'pick' })

    expect(refused.problems.date).toBeDefined()
    expect(opened.input.date).toBe(TODAY)
    expect(opened.problems).toEqual({})
    expect(closed.input.date).toBe(TODAY)
    expect(
      reduce(startGoalEventForm(filled), { type: 'pick' }).input.date
    ).toBe(filled.date)
  })

  it('changes the Goal Event it opened with, keeping its ID', () => {
    const event: GoalEvent = {
      id: 'kept',
      name: 'Gran fondo',
      date: '2027-05-20',
      sport: 'cycling',
      distanceMeters: 160_000,
      climbingMeters: null,
      courseType: null,
      priority: 'A',
      minimumTarget: { kind: 'finish' },
      stretchTarget: null,
    }
    const { reduce, saved } = formFor({ event })

    reduce(startGoalEventForm({ ...inputOf(event), priority: 'C' }), {
      type: 'save',
    })

    expect(saved).toEqual([
      {
        name: 'changeGoalEvent',
        payload: { ...event, priority: 'C' },
      },
    ])
  })
})
