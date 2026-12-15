import { v7 as uuidv7 } from 'uuid'
import { describe, expect, it } from 'vitest'

import type { GoalEvent } from '../domain/goal-event'
import { addGoalEvent, changeGoalEvent, removeGoalEvent } from './goal-events'
import type { GoalEventPorts } from './ports'

// Already 1 March everywhere: it is 01:00 twelve hours behind UTC.
const NOW = new Date('2027-03-01T13:00:00Z')
// After the half marathon below.
const MAY = new Date('2027-05-01T13:00:00Z')

const inMemory = () => {
  const stored = new Map<string, GoalEvent>()
  const ports: GoalEventPorts = {
    goalEvents: {
      find: async (id) => stored.get(id) ?? null,
      count: async () => stored.size,
      add: async (event) => {
        if (stored.has(event.id)) throw new Error('duplicate key value')
        stored.set(event.id, event)
      },
      change: async (event) => {
        stored.set(event.id, event)
      },
      remove: async (id) => {
        stored.delete(id)
      },
    },
    now: () => NOW,
  }
  return { ports, stored }
}

const halfMarathon = (): GoalEvent => ({
  id: uuidv7(),
  name: 'Spring half marathon',
  date: '2027-04-11',
  sport: 'running',
  distanceMeters: 21_097,
  climbingMeters: null,
  priority: 'B',
  minimumTarget: { kind: 'time', seconds: 6300 },
  stretchTarget: { kind: 'time', seconds: 6000 },
})

describe('addGoalEvent', () => {
  it('refuses a Goal Event past the 100 an Athlete may have, and counts none removed', async () => {
    const { ports, stored } = inMemory()
    for (let i = 0; i < 100; i += 1)
      await addGoalEvent(ports, halfMarathon(), NOW)
    const extra = halfMarathon()

    const refusal = await addGoalEvent(ports, extra, NOW)
    const [first] = stored.keys()
    await removeGoalEvent(ports, first ?? '')
    const afterRemoving = await addGoalEvent(ports, extra, NOW)

    expect(refusal).toMatchObject({
      status: 'refused',
      reason: 'too many goal events',
    })
    expect(afterRemoving).toEqual({ status: 'accepted' })
  })

  it('stores the Goal Event', async () => {
    const { ports, stored } = inMemory()
    const event = halfMarathon()

    expect(await addGoalEvent(ports, event, NOW)).toEqual({
      status: 'accepted',
    })
    expect(stored.get(event.id)).toEqual(event)
  })

  it('accepts a repeat and keeps what the first one stored', async () => {
    const { ports, stored } = inMemory()
    const event = halfMarathon()
    await addGoalEvent(ports, event, NOW)

    const again = await addGoalEvent(ports, { ...event, name: 'Renamed' }, NOW)

    expect(again).toEqual({ status: 'accepted' })
    expect(stored.get(event.id)?.name).toBe('Spring half marathon')
  })

  it('accepts a repeat that arrives once its date has passed', async () => {
    const { ports } = inMemory()
    const event = halfMarathon()
    await addGoalEvent(ports, event, NOW)
    const after = { ...ports, now: () => MAY }

    expect(await addGoalEvent(after, event, MAY)).toEqual({
      status: 'accepted',
    })
  })

  it('refuses a date that has passed everywhere on Earth', async () => {
    const { ports, stored } = inMemory()
    const event = { ...halfMarathon(), date: '2027-02-28' }

    expect(await addGoalEvent(ports, event, NOW)).toMatchObject({
      status: 'refused',
      reason: 'goal event in the past',
    })
    expect(stored.size).toBe(0)
  })

  it('accepts a date two years after the latest today anywhere, and refuses the day after', async () => {
    const { ports, stored } = inMemory()
    // 2 March is already today fourteen hours ahead of UTC.
    const furthest = { ...halfMarathon(), date: '2029-03-02' }
    const dayAfter = { ...halfMarathon(), date: '2029-03-03' }

    expect(await addGoalEvent(ports, furthest, NOW)).toEqual({
      status: 'accepted',
    })
    expect(await addGoalEvent(ports, dayAfter, NOW)).toMatchObject({
      status: 'refused',
      reason: 'goal event too far ahead',
    })
    expect([...stored.keys()]).toEqual([furthest.id])
  })

  it('refuses a past date from a phone clock set further back than the longest offline time', async () => {
    const { ports, stored } = inMemory()
    const event = { ...halfMarathon(), date: '1999-06-01' }

    const answer = await addGoalEvent(
      ports,
      event,
      new Date('1990-01-01T12:00:00Z')
    )

    expect(answer).toMatchObject({ reason: 'goal event in the past' })
    expect(stored.size).toBe(0)
  })

  it("accepts a date still today by the API's clock from a phone clock running ahead", async () => {
    const { ports } = inMemory()
    const event = { ...halfMarathon(), date: '2027-03-01' }

    const answer = await addGoalEvent(
      ports,
      event,
      new Date('2027-03-03T13:00:00Z')
    )

    expect(answer).toEqual({ status: 'accepted' })
  })

  it('accepts a date that is still today somewhere', async () => {
    const { ports } = inMemory()
    // Still 28 February twelve hours behind UTC, at 23:00.
    const event = { ...halfMarathon(), date: '2027-02-28' }
    const eleven = new Date('2027-03-01T11:00:00Z')
    const late = { ...ports, now: () => eleven }

    expect(await addGoalEvent(late, event, eleven)).toEqual({
      status: 'accepted',
    })
  })

  it('judges the date on the day the Athlete made the change, offline', async () => {
    const { ports } = inMemory()
    const event = { ...halfMarathon(), date: '2027-02-28' }

    const answer = await addGoalEvent(
      ports,
      event,
      new Date('2027-02-27T13:00:00Z')
    )

    expect(answer).toEqual({ status: 'accepted' })
  })

  it('refuses a stretch Target no faster than the minimum', async () => {
    const { ports, stored } = inMemory()
    const event: GoalEvent = {
      ...halfMarathon(),
      minimumTarget: { kind: 'time', seconds: 6300 },
      stretchTarget: { kind: 'time', seconds: 6300 },
    }

    expect(await addGoalEvent(ports, event, NOW)).toMatchObject({
      status: 'refused',
      reason: 'stretch target not harder',
    })
    expect(stored.size).toBe(0)
  })

  it('accepts a stretch time over a minimum of simply finishing', async () => {
    const { ports } = inMemory()
    const event: GoalEvent = {
      ...halfMarathon(),
      minimumTarget: { kind: 'finish' },
      stretchTarget: { kind: 'time', seconds: 7200 },
    }

    expect(await addGoalEvent(ports, event, NOW)).toEqual({
      status: 'accepted',
    })
  })
})

describe('changeGoalEvent', () => {
  it('keeps a ride’s course when an older phone leaves its climbing out, and gives a run none', async () => {
    const { ports, stored } = inMemory()
    const sportive = {
      ...halfMarathon(),
      sport: 'cycling' as const,
      distanceMeters: 100_000,
      climbingMeters: 1200,
    }
    await addGoalEvent(ports, sportive, NOW)
    const { climbingMeters: _left, ...fromOlderPhone } = sportive

    await changeGoalEvent(ports, { ...fromOlderPhone, name: 'Hills' }, NOW)
    const kept = stored.get(sportive.id)
    await changeGoalEvent(ports, { ...sportive, sport: 'running' }, NOW)

    expect(kept).toMatchObject({ name: 'Hills', climbingMeters: 1200 })
    expect(stored.get(sportive.id)?.climbingMeters).toBeNull()
  })

  it('replaces every detail', async () => {
    const { ports, stored } = inMemory()
    const event = halfMarathon()
    await addGoalEvent(ports, event, NOW)
    const changed: GoalEvent = {
      ...event,
      priority: 'A',
      minimumTarget: { kind: 'finish' },
      stretchTarget: null,
    }

    expect(await changeGoalEvent(ports, changed, NOW)).toEqual({
      status: 'accepted',
    })
    expect(stored.get(event.id)).toEqual(changed)
  })

  it('refuses a Goal Event the Athlete does not have', async () => {
    const { ports } = inMemory()

    expect(await changeGoalEvent(ports, halfMarathon(), NOW)).toMatchObject({
      status: 'refused',
      reason: 'goal event not found',
    })
  })

  it('refuses a removed Goal Event and does not bring it back', async () => {
    const { ports, stored } = inMemory()
    const event = halfMarathon()
    await addGoalEvent(ports, event, NOW)
    await removeGoalEvent(ports, event.id)

    expect(
      await changeGoalEvent(ports, { ...event, name: 'Back' }, NOW)
    ).toMatchObject({
      status: 'refused',
      reason: 'goal event not found',
    })
    expect(stored.has(event.id)).toBe(false)
  })

  it('refuses moving the date into the past', async () => {
    const { ports, stored } = inMemory()
    const event = halfMarathon()
    await addGoalEvent(ports, event, NOW)

    expect(
      await changeGoalEvent(ports, { ...event, date: '2027-02-01' }, NOW)
    ).toMatchObject({
      status: 'refused',
      reason: 'goal event in the past',
    })
    expect(stored.get(event.id)?.date).toBe('2027-04-11')
  })

  it('refuses moving the date more than two years ahead', async () => {
    const { ports, stored } = inMemory()
    const event = halfMarathon()
    await addGoalEvent(ports, event, NOW)

    expect(
      await changeGoalEvent(ports, { ...event, date: '2030-04-11' }, NOW)
    ).toMatchObject({
      status: 'refused',
      reason: 'goal event too far ahead',
    })
    expect(stored.get(event.id)?.date).toBe('2027-04-11')
  })

  it('accepts other changes to a Goal Event whose date has passed', async () => {
    const { ports } = inMemory()
    const event = halfMarathon()
    await addGoalEvent(ports, event, NOW)
    const after = { ...ports, now: () => MAY }

    expect(
      await changeGoalEvent(after, { ...event, name: 'Renamed' }, MAY)
    ).toEqual({ status: 'accepted' })
  })

  it('refuses a stretch Target no faster than the minimum', async () => {
    const { ports } = inMemory()
    const event = halfMarathon()
    await addGoalEvent(ports, event, NOW)

    expect(
      await changeGoalEvent(
        ports,
        {
          ...event,
          stretchTarget: { kind: 'time', seconds: 6400 },
        },
        NOW
      )
    ).toMatchObject({
      status: 'refused',
      reason: 'stretch target not harder',
    })
  })
})

describe('removeGoalEvent', () => {
  it('removes the Goal Event with all its details, and a second removal finds nothing', async () => {
    const { ports, stored } = inMemory()
    const event = halfMarathon()
    await addGoalEvent(ports, event, NOW)

    expect(await removeGoalEvent(ports, event.id)).toEqual({
      status: 'accepted',
    })
    expect(await removeGoalEvent(ports, event.id)).toMatchObject({
      status: 'refused',
      reason: 'goal event not found',
    })
    expect(stored.has(event.id)).toBe(false)
  })

  it('refuses a Goal Event the Athlete does not have', async () => {
    const { ports } = inMemory()

    expect(await removeGoalEvent(ports, uuidv7())).toMatchObject({
      status: 'refused',
      reason: 'goal event not found',
    })
  })
})
