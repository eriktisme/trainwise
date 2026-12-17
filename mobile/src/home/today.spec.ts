import type { PlannedWorkout } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { addDays } from '@/plan/days'
import { phase, week, workout } from '@/plan/fixtures'

import {
  homePlanOf,
  nextDaysOf,
  todayOf,
  todayPlannedOf,
  tomorrowOf,
  weekGlance,
} from './today'

const MONDAY = '2026-11-30'
const NOTHING = { done: new Set<string>(), missed: new Map() }

// An Activity at 7 in the morning of a day, matched as named, or on a day no plan covers.
const trained = (
  day: string,
  durationSeconds: number,
  status: string | null
) => ({
  startedAt: new Date(`${day}T07:00:00`),
  durationSeconds,
  match: status === null ? null : { status },
})

// One Week from MONDAY, alone in its Phase, with these Workouts.
const planOf = (workouts: readonly PlannedWorkout[]) => ({
  startsOn: MONDAY,
  phases: [
    {
      kind: 'base',
      startsOn: MONDAY,
      endsOn: addDays(MONDAY, 6),
      weeks: [week(MONDAY, workouts)],
    },
  ],
})

const TUESDAY = addDays(MONDAY, 1)
const run = workout(TUESDAY, 'running', 55, { id: 'run' })
const ride = workout(addDays(MONDAY, 5), 'cycling', 90, { id: 'ride' })

describe("Home's today slot", () => {
  it('says there is no plan, or that one is being drafted', () => {
    expect(homePlanOf({ current: undefined, draft: undefined }, false)).toEqual(
      { kind: 'no-plan' }
    )
    expect(homePlanOf({ current: undefined, draft: undefined }, true)).toEqual({
      kind: 'drafting',
    })
  })

  it('waits for the first Draft to be approved before it shows a Workout', () => {
    expect(homePlanOf({ current: undefined, draft: {} }, false)).toEqual({
      kind: 'draft',
    })
  })

  it('shows the current plan, and says when a newer Draft waits beside it', () => {
    expect(homePlanOf({ current: {}, draft: undefined }, false)).toMatchObject({
      kind: 'plan',
      draftWaiting: false,
    })
    expect(homePlanOf({ current: {}, draft: {} }, false)).toMatchObject({
      kind: 'plan',
      draftWaiting: true,
    })
  })
})

describe('today in the plan', () => {
  it('says whether today holds training, nothing planned, or no plan at all', () => {
    const plan = planOf([run])
    expect(todayPlannedOf(plan, TUESDAY)).toBe('training')
    expect(todayPlannedOf(plan, addDays(MONDAY, 2))).toBe('nothing')
    expect(todayPlannedOf(plan, addDays(MONDAY, -1))).toBe('no-plan')
    expect(todayPlannedOf(undefined, TUESDAY)).toBe('no-plan')
  })

  it("is the Workout planned on today's date", () => {
    const today = todayOf(planOf([run, ride]), [], TUESDAY, NOTHING)
    expect(today.kind).toBe('training')
    if (today.kind !== 'training') return
    expect(today.workouts.map(({ planned }) => planned.id)).toEqual(['run'])
  })

  it('is a rest day with nothing planned, and names the next Workout', () => {
    const today = todayOf(planOf([run, ride]), [], addDays(MONDAY, 2), NOTHING)
    expect(today.kind).toBe('rest')
    if (today.kind !== 'rest') return
    expect(today.next?.day).toBe(addDays(MONDAY, 5))
  })

  it('holds both Workouts of a double day, in the order planned', () => {
    const strength = workout(TUESDAY, 'strength', 40, { id: 'gym' })
    const today = todayOf(planOf([run, strength]), [], TUESDAY, NOTHING)
    if (today.kind !== 'training') throw new Error('A training day expected.')
    expect(today.workouts.map(({ planned }) => planned.id)).toEqual([
      'run',
      'gym',
    ])
  })

  it('reads done once an Activity carried the Workout out', () => {
    const today = todayOf(planOf([run]), [], TUESDAY, {
      ...NOTHING,
      done: new Set(['run']),
    })
    if (today.kind !== 'training') throw new Error('A training day expected.')
    expect(today.workouts[0]?.status).toBe('done')
  })

  it('knows a goal event day, by the Goal Event its Workout names', () => {
    const race = workout(TUESDAY, 'running', 240, {
      id: 'race',
      kind: 'goal-event',
      goalEventId: 'marathon',
    })
    const today = todayOf(
      planOf([race]),
      [{ id: 'marathon', name: 'Spring marathon', priority: 'A' }],
      TUESDAY,
      NOTHING
    )
    if (today.kind !== 'training') throw new Error('A training day expected.')
    expect(today.workouts[0]).toMatchObject({
      isGoalEvent: true,
      title: 'Spring marathon',
    })
  })

  it('is before or after the season on a day the plan does not cover', () => {
    const plan = planOf([run])
    expect(todayOf(plan, [], addDays(MONDAY, -1), NOTHING).kind).toBe('before')
    expect(todayOf(plan, [], addDays(MONDAY, 7), NOTHING).kind).toBe('over')
  })

  it('finds today in a later Week of the season', () => {
    const plan = { startsOn: MONDAY, phases: [phase('base', MONDAY, 3)] }
    const today = todayOf(plan, [], addDays(TUESDAY, 14), NOTHING)
    if (today.kind !== 'training') throw new Error('A training day expected.')
    expect(today.workouts[0]?.planned.date).toBe(addDays(TUESDAY, 14))
  })
})

const wednesdayRide = workout(addDays(MONDAY, 2), 'cycling', 60, { id: 'wed' })
const tomorrowAfter = (
  workouts: readonly PlannedWorkout[],
  done: readonly string[]
) => {
  const plan = planOf(workouts)
  const track = { ...NOTHING, done: new Set(done) }
  return tomorrowOf(plan, [], todayOf(plan, [], TUESDAY, track), TUESDAY, track)
}

describe('tomorrow on Home', () => {
  it("shows tomorrow's Workout only once every Workout today is done", () => {
    const strength = workout(TUESDAY, 'strength', 40, { id: 'gym' })

    expect(
      tomorrowAfter([run, strength, wednesdayRide], ['run'])
    ).toBeUndefined()
    const tomorrow = tomorrowAfter(
      [run, strength, wednesdayRide],
      ['run', 'gym']
    )
    if (tomorrow?.kind !== 'training') throw new Error('Training expected.')
    expect(tomorrow.workouts.map(({ planned }) => planned.id)).toEqual(['wed'])
  })

  it('says tomorrow is a rest day, and names the next Workout after it', () => {
    const tomorrow = tomorrowAfter([run, ride], ['run'])

    expect(tomorrow).toMatchObject({
      kind: 'rest',
      next: { day: addDays(MONDAY, 5) },
    })
  })
})

describe("this week's line", () => {
  it('is left out on a day the plan does not cover', () => {
    expect(
      weekGlance(planOf([run]), addDays(MONDAY, -1), [], [])
    ).toBeUndefined()
  })

  it('says what was done with nothing planned, never of a planned 0 min, and why', () => {
    const glance = weekGlance(
      planOf([]),
      addDays(MONDAY, 2),
      [trained(TUESDAY, 3 * 3600, 'extra')],
      [{ type: 'injury', startsOn: addDays(MONDAY, 2), endsOn: null }]
    )
    expect(glance?.caption).toBe('3 h 00 done')
    expect(glance?.why).toBe('Time off while you recover from your injury.')
  })

  it('counts only the days the plan covers, which are the days its planned time is on', () => {
    const wednesday = addDays(MONDAY, 2)
    const glance = weekGlance(
      { ...planOf([workout(wednesday, 'running', 60)]), startsOn: wednesday },
      wednesday,
      [
        trained(MONDAY, 3 * 3600, null),
        trained(wednesday, 1800, 'matched'),
        trained(wednesday, 900, 'not-training'),
      ],
      []
    )
    expect(glance?.caption).toBe('30 min of 1 h 00')
    expect(glance?.doneSeconds).toBe(1800)
  })
})

const nextAfter = (
  workouts: readonly PlannedWorkout[],
  done: readonly string[],
  today = TUESDAY,
  timeOff: Parameters<typeof nextDaysOf>[4] = []
) => {
  const plan = planOf(workouts)
  const track = { ...NOTHING, done: new Set(done) }
  return nextDaysOf(plan, [], todayOf(plan, [], today, track), today, timeOff)
}

describe('the coming days under today', () => {
  it('lists the next three days from tomorrow, a rest day with no Workouts', () => {
    const next = nextAfter([run, wednesdayRide, ride], [])
    expect(next.map(({ day }) => day)).toEqual([
      addDays(MONDAY, 2),
      addDays(MONDAY, 3),
      addDays(MONDAY, 4),
    ])
    expect(next.map(({ workouts }) => workouts.length)).toEqual([1, 0, 0])
  })

  it("starts the day after tomorrow once today is done, as tomorrow's card shows tomorrow", () => {
    const next = nextAfter([run, wednesdayRide, ride], ['run'])
    expect(next.map(({ day }) => day)).toEqual([
      addDays(MONDAY, 3),
      addDays(MONDAY, 4),
      addDays(MONDAY, 5),
    ])
    expect(next[2]?.workouts.map(({ opens }) => opens)).toEqual(['ride'])
  })

  it('lists only days the plan covers, so none past its end reads as rest', () => {
    const next = nextAfter([ride], [], addDays(MONDAY, 4))
    expect(next.map(({ day }) => day)).toEqual([
      addDays(MONDAY, 5),
      addDays(MONDAY, 6),
    ])
  })

  it('says a day is time off rather than rest', () => {
    const next = nextAfter([run], [], TUESDAY, [
      { type: 'illness', startsOn: addDays(MONDAY, 3), endsOn: null },
    ])
    expect(next.map(({ away }) => away)).toEqual([
      undefined,
      'illness',
      'illness',
    ])
  })
})
