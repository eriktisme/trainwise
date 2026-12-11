import { v7 as uuidv7 } from 'uuid'
import { describe, expect, it } from 'vitest'

import type { GoalEvent, PlanInput } from '@/domain/engine'

import { keyedWorkoutsOf } from '../domain/workouts'
import {
  ACCEPTED,
  keptIdOf,
  type SeasonPlanVersion,
} from '../domain/season-plan'
import type { ApprovalPorts } from './ports'
import {
  approveSeasonPlan,
  draftSeasonPlan,
  redraftSeasonPlan,
} from './season-plans'

const NOW = new Date('2027-01-04T09:00:00Z')

const inputOn = (
  startsOn: string,
  hoursPerWeek = 6,
  goalEvents: readonly GoalEvent[] = []
): PlanInput => ({
  startsOn,
  goalEvents,
  availability: {
    hoursPerWeek,
    preferredDays: [
      { day: 'tuesday', times: ['evening'] },
      { day: 'saturday', times: ['morning'] },
    ],
    doubleDays: [],
    gymAccess: false,
  },
  interruptions: [],
  thresholds: [],
  recentActivities: [{ on: '2026-12-29', sport: 'running', trainingLoad: 60 }],
})

const EMPTY = {
  engineVersion: '',
  startsOn: '2027-01-04',
  phases: [],
  tradeOffs: [],
}

const nextDay = (day: string): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 864e5).toISOString().slice(0, 10)

const inMemory = () => {
  const versions: SeasonPlanVersion[] = []
  const approved: string[] = []
  let hours: number | null = 6
  let goalEvents: readonly GoalEvent[] = []
  let clock = NOW.getTime()
  let today = '2027-01-04'
  const current = () =>
    versions.find((each) => each.id === approved.at(-1)) ?? null
  const ports: ApprovalPorts = {
    seasonPlans: {
      lock: async () => {},
      find: async (id) => versions.find((each) => each.id === id) ?? null,
      current: async () => current(),
      newest: async () => versions.at(-1) ?? null,
      add: async (version) => {
        versions.push({ ...version, draftedAt: new Date((clock += 1000)) })
      },
      approve: async (id) => {
        approved.push(id)
      },
    },
    inputFor: async (startsOn) =>
      hours === null ? null : inputOn(startsOn, hours, goalEvents),
    now: () => new Date((clock += 1000)),
    today: async () => today,
    // The current Version decides every day it covers, as when only one was approved before.
    daysPlanned: async (from, until) => {
      const plan = current()?.plan
      if (plan === undefined) return []
      const keyed = keyedWorkoutsOf(plan)
      const days = []
      for (let date = from; date <= until; date = nextDay(date))
        if (date >= plan.startsOn)
          days.push({
            date,
            workouts: keyed.filter(({ workout }) => workout.date === date),
          })
      return days
    },
    doneAfter: async () => [],
  }
  return {
    ports,
    setToday: (to: string) => {
      today = to
    },
    versions,
    approved,
    setHours: (to: number | null) => {
      hours = to
    },
    setGoalEvents: (to: readonly GoalEvent[]) => {
      goalEvents = to
    },
    /** A change made now, as the message announcing it records it. */
    changeNow: () => new Date((clock += 1000)),
    advanceDays: (days: number) => {
      clock += days * 24 * 60 * 60 * 1000
    },
  }
}

const draft = (startsOn = '2027-01-04') => ({ id: uuidv7(), startsOn })

describe('drafting a Season Plan', () => {
  it('keeps a Draft made from the same ID once, however often it is asked for', async () => {
    const { ports, versions } = inMemory()
    const first = draft()

    await draftSeasonPlan(ports, first)
    await draftSeasonPlan(ports, first)

    expect(versions.map(({ id }) => id)).toEqual([first.id])
  })

  it('is refused while the Athlete has no Availability', async () => {
    const { ports, versions, setHours } = inMemory()
    setHours(null)

    const answer = await draftSeasonPlan(ports, draft())

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'no availability',
    })
    expect(versions).toEqual([])
  })

  it('leaves out a Goal Event more than two years ahead, such as one an older API kept', async () => {
    const { ports, versions, setGoalEvents } = inMemory()
    const race = (id: string, date: string): GoalEvent => ({
      id,
      name: id,
      date,
      sport: 'running',
      distanceMeters: 42_195,
      priority: 'A',
      minimumTarget: { kind: 'finish' },
      stretchTarget: null,
    })
    setGoalEvents([race('near', '2028-10-10'), race('far', '2031-10-10')])

    await draftSeasonPlan(ports, draft())

    const lastDay = versions[0]?.plan.phases.at(-1)?.endsOn ?? ''
    expect(versions[0]?.input.goalEvents.map(({ id }) => id)).toEqual(['near'])
    expect(lastDay < '2029-01-04').toBe(true)
  })

  it('never plans a day already past everywhere, for a Draft made offline days ago', async () => {
    const { ports, versions } = inMemory()

    await draftSeasonPlan(ports, draft('2026-12-20'))

    expect(versions[0]?.input.startsOn).toBe('2027-01-03')
  })

  it('never plans a day that is not yet today anywhere, for a phone clock set ahead', async () => {
    const { ports, versions } = inMemory()

    await draftSeasonPlan(ports, draft('2027-01-09'))

    expect(versions[0]?.input.startsOn).toBe('2027-01-04')
  })
})

const redraft = (changedAt: Date) => ({ id: uuidv7(), changedAt })

describe('drafting a Season Plan again after a change', () => {
  it('drafts only when the engine would read something new', async () => {
    const { ports, versions, setHours, changeNow } = inMemory()
    await draftSeasonPlan(ports, draft())

    const same = await redraftSeasonPlan(ports, redraft(changeNow()))
    setHours(8)
    const changed = await redraftSeasonPlan(ports, redraft(changeNow()))

    expect(same).toBe('unchanged')
    expect(changed).toEqual({ status: 'accepted' })
    expect(
      versions.map(({ input }) => input.availability.hoursPerWeek)
    ).toEqual([6, 8])
  })

  it('leaves an Athlete without any Version to ask for their first', async () => {
    const { ports, versions, changeNow } = inMemory()

    const answer = await redraftSeasonPlan(ports, redraft(changeNow()))

    expect(answer).toBe('no season plan yet')
    expect(versions).toEqual([])
  })

  it('leaves a Draft made after the change in place, such as the one the phone asks for right after it', async () => {
    const { ports, versions, setHours, changeNow } = inMemory()
    const changedAt = changeNow()
    const theirs = draft()
    await draftSeasonPlan(ports, theirs)
    // Something else the engine reads moved on since, such as an Activity imported.
    setHours(8)

    const answer = await redraftSeasonPlan(ports, redraft(changedAt))

    expect(answer).toBe('drafted since the change')
    expect(versions.map(({ id }) => id)).toEqual([theirs.id])
  })

  it("keeps the newest Version's first day while it is still today somewhere, then plans from today in UTC", async () => {
    const { ports, versions, setHours, changeNow, advanceDays } = inMemory()
    // The Athlete's own today, a day behind UTC's.
    await draftSeasonPlan(ports, draft('2027-01-03'))
    setHours(8)
    await redraftSeasonPlan(ports, redraft(changeNow()))
    advanceDays(2)
    setHours(9)
    await redraftSeasonPlan(ports, redraft(changeNow()))

    expect(versions.map(({ input }) => input.startsOn)).toEqual([
      '2027-01-03',
      '2027-01-03',
      '2027-01-06',
    ])
  })
})

describe('approving a Season Plan', () => {
  it('makes the newest Draft current, and leaves the Version it replaces as it was', async () => {
    const { ports, versions, approved, setHours } = inMemory()
    const first = draft()
    await draftSeasonPlan(ports, first)
    await approveSeasonPlan(ports, first.id)
    const before = structuredClone(versions[0])
    setHours(8)
    const second = draft()
    await draftSeasonPlan(ports, second)

    const answer = await approveSeasonPlan(ports, second.id)

    expect(answer).toEqual({ status: 'accepted' })
    expect(approved).toEqual([first.id, second.id])
    expect(versions[1]?.basedOnId).toBe(first.id)
    expect(versions[0]).toEqual(before)
  })

  it("keeps today's Workouts as the Athlete has them, and the Draft's from tomorrow", async () => {
    const { ports, versions, approved, setHours, setToday } = inMemory()
    const first = draft()
    await draftSeasonPlan(ports, first)
    await approveSeasonPlan(ports, first.id)
    setToday('2027-01-05')
    // So little time that the Draft plans nothing on Tuesday the 5th.
    setHours(1)
    const second = draft()
    await draftSeasonPlan(ports, second)
    const on = (version: SeasonPlanVersion | undefined, date: string) =>
      keyedWorkoutsOf(version?.plan ?? EMPTY)
        .filter(({ workout }) => workout.date === date)
        .map(({ key, workout }) => ({
          key,
          minutes: workout.kind === 'goal-event' ? 0 : workout.minutes,
        }))
    const drafted = versions.at(-1)

    const answer = await approveSeasonPlan(ports, second.id)
    const again = await approveSeasonPlan(ports, second.id)

    expect([answer, again]).toEqual([ACCEPTED, ACCEPTED])
    expect(approved).toEqual([first.id, keptIdOf(second.id)])
    const kept = versions.at(-1)
    expect(on(drafted, '2027-01-05')).not.toEqual(on(versions[0], '2027-01-05'))
    expect(on(kept, '2027-01-05')).toEqual(on(versions[0], '2027-01-05'))
    expect(on(kept, '2027-01-09')).toEqual(on(drafted, '2027-01-09'))
  })

  it('drafts again on top of the Version keeping today when the inputs moved on since the Draft, as pain reported meanwhile does', async () => {
    const { ports, versions, approved, setHours, setToday } = inMemory()
    const first = draft()
    await draftSeasonPlan(ports, first)
    await approveSeasonPlan(ports, first.id)
    setToday('2027-01-05')
    setHours(1)
    const second = draft()
    await draftSeasonPlan(ports, second)
    setHours(2)

    await approveSeasonPlan(ports, second.id)

    expect(approved.at(-1)).toBe(keptIdOf(second.id))
    expect(versions.at(-1)).toMatchObject({
      basedOnId: keptIdOf(second.id),
      input: { availability: { hoursPerWeek: 2 } },
    })
  })

  it('accepts approving the current Season Plan again and changes nothing', async () => {
    const { ports, approved } = inMemory()
    const first = draft()
    await draftSeasonPlan(ports, first)
    await approveSeasonPlan(ports, first.id)

    const again = await approveSeasonPlan(ports, first.id)

    expect(again).toEqual({ status: 'accepted' })
    expect(approved).toEqual([first.id])
  })

  it('refuses a Draft made before another Version was approved', async () => {
    const { ports, approved } = inMemory()
    const older = draft()
    const newer = draft()
    await draftSeasonPlan(ports, older)
    await draftSeasonPlan(ports, newer)
    await approveSeasonPlan(ports, newer.id)

    const answer = await approveSeasonPlan(ports, older.id)

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'season plan moved on',
      message: expect.any(String),
    })
    expect(approved).toEqual([newer.id])
  })

  it('refuses a Draft a newer one has replaced', async () => {
    const { ports, approved } = inMemory()
    const older = draft()
    await draftSeasonPlan(ports, older)
    await draftSeasonPlan(ports, draft())

    const answer = await approveSeasonPlan(ports, older.id)

    expect(answer).toMatchObject({ status: 'refused', reason: 'newer draft' })
    expect(approved).toEqual([])
  })

  it('refuses a Version the Athlete does not have', async () => {
    const { ports } = inMemory()

    const answer = await approveSeasonPlan(ports, uuidv7())

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'season plan not found',
    })
  })
})
