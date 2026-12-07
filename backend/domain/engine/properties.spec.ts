import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { dayNumber, dayOf, WEEKDAYS, weekdayIndex } from './days'
import {
  STARTS_ON,
  THRESHOLDS,
  trainingOf,
  weeksOf,
  workoutsOf,
} from './examples'
import type { GoalEvent, Interruption, PlanInput } from './inputs'
import { historyLoads, planSeason } from './plan-season'
import { FLOOR_LOAD } from './rules'

const start = dayNumber(STARTS_ON)

const day = (from: number, to: number) =>
  fc.integer({ min: from, max: to }).map((n) => dayOf(start + n))

const goalEvents = fc.array(
  fc.record<GoalEvent>({
    id: fc.uuid(),
    name: fc.constant('Goal Event'),
    date: day(-10, 300),
    sport: fc.constantFrom('running', 'cycling'),
    distanceMeters: fc.constantFrom(
      5_000,
      10_000,
      21_097,
      42_195,
      100_000,
      180_000
    ),
    priority: fc.constantFrom('A', 'B', 'C'),
    minimumTarget: fc.constant({ kind: 'finish' as const }),
    stretchTarget: fc.constant(null),
  }),
  { maxLength: 4 }
)

const interruptions = fc.array(
  fc
    .record({
      id: fc.uuid(),
      type: fc.constantFrom(
        'holiday',
        'travel',
        'illness',
        'injury',
        'surgery'
      ),
      from: fc.integer({ min: -5, max: 250 }),
      length: fc.integer({ min: 0, max: 40 }),
      untilCleared: fc.boolean(),
      restriction: fc.constantFrom(
        null,
        'no-training',
        'no-running',
        'easy-only',
        'easy-cycling-only'
      ),
    })
    .map(
      ({ id, type, from, length, untilCleared, restriction }): Interruption => {
        const medical =
          type === 'illness' || type === 'injury' || type === 'surgery'
        return {
          id,
          type,
          startsOn: dayOf(start + from),
          endsOn: medical && untilCleared ? null : dayOf(start + from + length),
          restriction: medical ? restriction : null,
        }
      }
    ),
  { maxLength: 3 }
)

const inputs: fc.Arbitrary<PlanInput> = fc.record({
  startsOn: day(0, 6),
  goalEvents,
  availability: fc
    .record({
      hoursPerWeek: fc
        .integer({ min: 1, max: 40 })
        .map((half) => half / 2 + 0.5),
      days: fc.subarray([...WEEKDAYS], { minLength: 1 }),
      doubles: fc.subarray([...WEEKDAYS]),
      gymAccess: fc.boolean(),
    })
    .map(({ hoursPerWeek, days, doubles, gymAccess }) => ({
      hoursPerWeek,
      preferredDays: days.map((each) => ({
        day: each,
        times: ['morning' as const],
      })),
      doubleDays: doubles.filter((each) => days.includes(each)),
      gymAccess,
    })),
  interruptions,
  thresholds: fc.constantFrom(THRESHOLDS, [], THRESHOLDS.slice(1)),
  recentActivities: fc.array(
    fc.record({
      on: day(-28, -1),
      sport: fc.constantFrom('running', 'cycling', 'strength', 'mobility'),
      trainingLoad: fc.integer({ min: 0, max: 250 }),
    }),
    { maxLength: 30 }
  ),
})

const covers = (each: Interruption, date: string) =>
  each.startsOn <= date && (each.endsOn === null || date <= each.endsOn)

const RUNS = { numRuns: 150, seed: 25 }

describe('whatever the inputs', () => {
  it('plans no Workout inside an Interruption that stops training, and only easy, allowed ones under a Restriction', () => {
    fc.assert(
      fc.property(inputs, (input) => {
        for (const workout of trainingOf(planSeason(input))) {
          const covering = input.interruptions.filter((each) =>
            covers(each, workout.date)
          )
          if (covering.length === 0) continue
          expect(
            covering.some(
              (each) =>
                each.endsOn === null ||
                each.restriction === null ||
                each.restriction === 'no-training'
            )
          ).toBe(false)
          expect(workout.kind).toBe('easy')
          expect(workout.minutes).toBeLessThanOrEqual(45)
          if (covering.some((each) => each.restriction !== 'easy-only'))
            expect(workout.sport).toBe('cycling')
        }
      }),
      RUNS
    )
  })

  it('never lets a Week rise more than 10% over the busiest of the four before it', () => {
    fc.assert(
      fc.property(inputs, (input) => {
        const loads = [
          ...historyLoads(input),
          ...weeksOf(planSeason(input)).map((week) => week.trainingLoad),
        ]
        loads.slice(4).forEach((load, i) => {
          const busiest = Math.max(...loads.slice(i, i + 4))
          expect(load).toBeLessThanOrEqual(Math.max(1.1 * busiest, FLOOR_LOAD))
        })
      }),
      RUNS
    )
  })

  it('keeps hard days and Goal Events at least a day apart', () => {
    fc.assert(
      fc.property(inputs, (input) => {
        const days = [
          ...new Set(
            workoutsOf(planSeason(input))
              .filter((w) => w.kind === 'hard')
              .map((w) => dayNumber(w.date))
          ),
        ].toSorted((a, b) => a - b)
        const events = input.goalEvents
          .filter((event) => event.date >= input.startsOn)
          .map((event) => dayNumber(event.date))
        days
          .slice(1)
          .forEach((n, i) =>
            expect(n - (days[i] ?? 0)).toBeGreaterThanOrEqual(2)
          )
        for (const n of days)
          for (const event of events) expect(Math.abs(n - event)).not.toBe(1)
      }),
      RUNS
    )
  })

  it('stays within the Athlete’s days, double days, hours and gym', () => {
    fc.assert(
      fc.property(inputs, (input) => {
        const { availability } = input
        const plan = planSeason(input)
        for (const week of weeksOf(plan)) {
          expect(week.minutes).toBeLessThanOrEqual(
            availability.hoursPerWeek * 60
          )
          expect(week.trainingLoad).toBeLessThanOrEqual(week.ceiling)
        }
        const perDay = new Map<string, number>()
        for (const workout of trainingOf(plan)) {
          const weekday = WEEKDAYS[weekdayIndex(dayNumber(workout.date))]
          expect(
            availability.preferredDays.some((d) => d.day === weekday)
          ).toBe(true)
          expect(workout.date >= input.startsOn).toBe(true)
          if (workout.kind === 'strength')
            expect(availability.gymAccess).toBe(true)
          perDay.set(workout.date, (perDay.get(workout.date) ?? 0) + 1)
        }
        for (const [date, count] of perDay) {
          const weekday = WEEKDAYS[weekdayIndex(dayNumber(date))]
          expect(count).toBeLessThanOrEqual(
            availability.doubleDays.some((d) => d === weekday) ? 2 : 1
          )
        }
      }),
      RUNS
    )
  })

  it('gives the same plan for the same inputs, in whatever order the lists arrive', () => {
    fc.assert(
      fc.property(inputs, (input) => {
        const reversed: PlanInput = {
          ...input,
          goalEvents: input.goalEvents.toReversed(),
          interruptions: input.interruptions.toReversed(),
          recentActivities: input.recentActivities.toReversed(),
        }
        expect(planSeason(reversed)).toEqual(planSeason(input))
      }),
      RUNS
    )
  })
})
