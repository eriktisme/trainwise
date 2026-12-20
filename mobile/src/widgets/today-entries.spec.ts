import type { PlannedWorkout } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { addDays } from '@/plan/days'
import { week, workout } from '@/plan/fixtures'

import { WIDGET_DAYS, type WidgetFacts, widgetTimeline } from './today-entries'

const MONDAY = '2026-11-30'
// Written at a quarter to seven on Monday morning, phone time.
const WRITTEN = new Date(2026, 10, 30, 6, 45)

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

const intervals = workout(MONDAY, 'running', 55, {
  id: 'intervals',
  kind: 'hard',
  template: 'threshold-run',
  intervals: { repeats: 4, minutes: 8 },
  zone: 4,
})
const ride = workout(addDays(MONDAY, 3), 'cycling', 90, {
  id: 'ride',
  template: 'endurance-ride',
})

const facts = (more: Partial<WidgetFacts> = {}): WidgetFacts => ({
  plan: planOf([intervals, ride]),
  goalEvents: [],
  missed: new Map(),
  timeOff: [],
  activities: [],
  deliveries: [],
  ...more,
})

const sent = {
  workoutId: 'intervals',
  status: 'sent',
  failure: null,
  updatedAt: WRITTEN,
}

describe("the Today widget's timeline", () => {
  it('holds one entry a day for a week, each from local midnight', () => {
    const entries = widgetTimeline(facts(), WRITTEN)

    expect(entries).toHaveLength(WIDGET_DAYS)
    expect(entries.map(({ date }) => date)).toEqual(
      Array.from(
        { length: WIDGET_DAYS },
        (_, at) => new Date(2026, 10, 30 + at)
      )
    )
  })

  it("shows today's Workout planned, with the Zone apart and whether it is on the watch", () => {
    const [today] = widgetTimeline(facts({ deliveries: [sent] }), WRITTEN)

    expect(today?.props).toMatchObject({
      kind: 'planned',
      sport: 'running',
      target: 'Z4',
      watch: 'On your watch',
      next: { when: 'Thu' },
    })
    expect(today?.props.line).not.toContain('Z4')
  })

  it('shows a rest day with the next Workout, tomorrow by that word', () => {
    const entries = widgetTimeline(facts(), WRITTEN)

    expect(entries[2]?.props).toMatchObject({
      kind: 'rest',
      next: { when: 'Tomorrow', title: 'Endurance ride' },
    })
  })

  it("shows today's Workout done with Home's planned-versus-done result", () => {
    const [today] = widgetTimeline(
      facts({
        activities: [
          {
            workoutId: 'intervals',
            sport: 'running',
            durationSeconds: 56 * 60,
            trainingLoad: 68,
            effort: 4,
            match: {
              status: 'matched',
              workoutId: 'intervals',
              workoutDate: MONDAY,
              comparison: {
                completion: 'completed',
                time: { planned: 3300, done: 3360, verdict: 'on-target' },
                trainingLoad: { planned: 65, done: 68, verdict: 'on-target' },
                steps: null,
              },
            },
          },
        ],
      }),
      WRITTEN
    )

    expect(today?.props).toMatchObject({
      kind: 'done',
      result: { positive: true, compare: 'load 68 of 65' },
    })
    expect(today?.props.watch).toBeUndefined()
    expect(today?.props.result?.time).toMatch(/^56 min of 55 min$/)
  })

  it('shows the later of two Workouts on a double day once the first is done', () => {
    const strength = workout(MONDAY, 'strength', 40, { id: 'gym' })
    const [today] = widgetTimeline(
      facts({
        plan: planOf([intervals, strength]),
        activities: [
          {
            workoutId: 'intervals',
            sport: 'running',
            durationSeconds: 3300,
            trainingLoad: null,
            effort: null,
            match: null,
          },
        ],
      }),
      WRITTEN
    )

    expect(today?.props).toMatchObject({ kind: 'planned', sport: 'strength' })
  })

  it('holds no null anywhere, which the widget would refuse', () => {
    const entries = widgetTimeline(facts({ deliveries: [sent] }), WRITTEN)

    expect(JSON.stringify(entries)).not.toContain('null')
  })

  it('says there is no plan yet on every day, with no age', () => {
    const entries = widgetTimeline(facts({ plan: undefined }), WRITTEN)

    expect(new Set(entries.map(({ props }) => props.kind))).toEqual(
      new Set(['note'])
    )
    expect(entries.every(({ props }) => props.asOf === undefined)).toBe(true)
  })

  it('says how old a day is once it is later than the day it was written', () => {
    const entries = widgetTimeline(facts(), WRITTEN)

    expect(entries[0]?.props.asOf).toBeUndefined()
    expect(entries.slice(1).map(({ props }) => props.asOf)).toEqual(
      Array.from({ length: WIDGET_DAYS - 1 }, () => 'As of Mon')
    )
  })

  it('says the season is over on the days past its end', () => {
    const entries = widgetTimeline(facts(), new Date(2026, 11, 3, 9))

    expect(entries.slice(4).map(({ props }) => props.kind)).toEqual([
      'note',
      'note',
      'note',
    ])
  })
})
