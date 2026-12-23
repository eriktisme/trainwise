import { isDeepStrictEqual } from 'node:util'

import * as fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { checkChange, countedLoad, doneOf } from './check'
import { dayNumber, dayOf, WEEKDAYS, weekdayIndex } from './days'
import {
  codesOf,
  THRESHOLDS,
  trainingOf,
  weeksOf,
  workoutsOf,
} from './examples'
import { SCENARIOS } from './golden/scenarios'
import type { GoalEvent, Interruption, PlanInput } from './inputs'
import type { SeasonPlan, Week, Workout } from './plan'
import { historyLoads, loadingWeeksUpTo, planSeason } from './plan-season'
import { EASY_MOST_MINUTES, FLOOR_LOAD, LONG_LEAST_MINUTES } from './rules'

// Leap days and the weeks clocks change in Europe and the United States, which a calendar bug would trip on.
const AWKWARD_DAYS = [
  '2028-02-29',
  '2032-02-29',
  '2027-03-14',
  '2027-03-28',
  '2027-10-31',
  '2027-11-07',
  '2028-03-26',
  '2028-10-29',
  '2027-12-27',
]

const startsOn = fc.oneof(
  fc
    .integer({ min: dayNumber('2024-01-01'), max: dayNumber('2035-12-31') })
    .map(dayOf),
  fc.constantFrom(...AWKWARD_DAYS)
)

const inputs: fc.Arbitrary<PlanInput> = startsOn.chain((first) => {
  const start = dayNumber(first)
  const day = (from: number, to: number) =>
    fc.integer({ min: from, max: to }).map((n) => dayOf(start + n))
  return fc.record({
    startsOn: fc.constant(first),
    goalEvents: fc.array(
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
    ),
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
    interruptions: fc.array(
      fc
        .record({
          id: fc.uuid(),
          type: fc.constantFrom(
            'holiday',
            'travel',
            'illness',
            'injury',
            'surgery',
            'busy'
          ),
          easeBack: fc.boolean(),
          from: fc.integer({ min: -30, max: 250 }),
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
          ({
            id,
            type,
            from,
            length,
            untilCleared,
            restriction,
            easeBack,
          }): Interruption => {
            const medical =
              type === 'illness' || type === 'injury' || type === 'surgery'
            return {
              id,
              type,
              startsOn: dayOf(start + from),
              endsOn:
                medical && untilCleared ? null : dayOf(start + from + length),
              restriction: medical ? restriction : null,
              ...(type === 'busy' ? { easeBack } : {}),
            }
          }
        ),
      { maxLength: 3 }
    ),
    thresholds: fc.constantFrom(THRESHOLDS, [], THRESHOLDS.slice(1)),
    recentActivities: fc.array(
      fc.record({
        on: day(-34, -1),
        sport: fc.constantFrom('running', 'cycling', 'strength', 'mobility'),
        trainingLoad: fc.integer({ min: 0, max: 250 }),
      }),
      { maxLength: 30 }
    ),
    strengthFocus: fc.constantFrom('lower body', 'full body'),
    recentRuns: fc.option(
      fc.array(
        fc.record({
          on: day(-34, -1),
          minutes: fc.integer({ min: 5, max: 200 }),
        }),
        { maxLength: 12 }
      ),
      { nil: undefined }
    ),
  })
})

const shuffled = <T>(items: readonly T[]): fc.Arbitrary<T[]> =>
  fc.shuffledSubarray([...items], {
    minLength: items.length,
    maxLength: items.length,
  })

/** The same inputs, and the same inputs with every list in another order. */
const reordered = inputs.chain((input) =>
  fc
    .record({
      goalEvents: shuffled(input.goalEvents),
      interruptions: shuffled(input.interruptions),
      recentActivities: shuffled(input.recentActivities),
      thresholds: shuffled(input.thresholds),
      preferredDays: shuffled(input.availability.preferredDays),
    })
    .map(({ preferredDays, ...lists }): [PlanInput, PlanInput] => [
      input,
      {
        ...input,
        ...lists,
        availability: { ...input.availability, preferredDays },
      },
    ])
)

const STRENGTH_LEFT_OUT = [
  'strength-no-room',
  'strength-trimmed',
  'strength-time-off',
  'strength-around-goal-event',
  'strength-turned-back',
  'strength-made-way',
]

const covers = (each: Interruption, date: string) =>
  each.startsOn <= date && (each.endsOn === null || date <= each.endsOn)

const minutesOf = (w: Workout | undefined): number =>
  w === undefined || w.kind === 'goal-event' ? 0 : w.minutes

const plannedEvents = (input: PlanInput, plan: SeasonPlan): GoalEvent[] => {
  const ids = new Set(
    workoutsOf(plan).flatMap((w) =>
      w.kind === 'goal-event' ? [w.goalEventId] : []
    )
  )
  return input.goalEvents.filter((event) => ids.has(event.id))
}

// A fixed seed in CI; ENGINE_SEED=random, or a number, for an occasional wider search.
const seed = process.env.ENGINE_SEED
const RUNS = {
  numRuns: 500,
  ...(seed === 'random'
    ? {}
    : { seed: seed === undefined ? 25 : Number(seed) }),
}

// CPU time, unlike a wall clock, rises only with a slower engine, not a busy machine.
const CPU_BUDGET_MS = 5_000
// This thread's alone, so the budget holds if Vitest ever runs files as threads of one process.
let cpuAtStart = process.threadCpuUsage()
beforeEach(() => {
  cpuAtStart = process.threadCpuUsage()
})
afterEach(() => {
  const { user, system } = process.threadCpuUsage(cpuAtStart)
  expect((user + system) / 1000).toBeLessThan(CPU_BUDGET_MS)
})

// Vitest cannot interrupt a synchronous property, only fail one that ran longer, so this is set past any load and leaves the budget to CPU time.
describe('whatever the inputs', { timeout: 120_000 }, () => {
  it('plans nothing inside an Interruption that stops training, no Goal Event inside any, and only easy, allowed Workouts under a Restriction', async () => {
    await fc.assert(
      fc.property(inputs, (input) => {
        for (const workout of workoutsOf(planSeason(input))) {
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
          if (workout.kind !== 'easy') continue
          const short = covering.some(
            (each) => each.restriction !== 'easy-only'
          )
          expect(workout.minutes).toBeLessThanOrEqual(
            short ? 45 : EASY_MOST_MINUTES[workout.sport]
          )
          if (short) expect(workout.sport).toBe('cycling')
        }
      }),
      RUNS
    )
  })

  it('never lets a Week rise more than 10% over the busiest of the four before it, nor its limit below two easy hours', async () => {
    await fc.assert(
      fc.property(inputs, (input) => {
        const weeks = weeksOf(planSeason(input))
        const loads = [...historyLoads(input), ...weeks.map(countedLoad)]
        weeks.forEach((week, i) => {
          const busiest = Math.max(...loads.slice(i, i + 4))
          // A return from time off grows back to the training before it, never past it.
          const before = codesOf(week.reasons).includes('restart-capped')
            ? Math.max(...loads.slice(0, i + 4))
            : 0
          expect(countedLoad(week)).toBeLessThanOrEqual(
            Math.max(1.1 * busiest, before, FLOOR_LOAD, doneOf(week))
          )
          expect(week.ceiling).toBeGreaterThanOrEqual(FLOOR_LOAD)
        })
      }),
      RUNS
    )
  })

  it('plans no run more than 10% longer than the longest of the 30 days before it, nor holds one under 30 minutes, save a hard one at its shortest', async () => {
    await fc.assert(
      fc.property(inputs, (input) => {
        if (input.recentRuns === undefined) return
        const planned = trainingOf(planSeason(input)).flatMap((w) =>
          w.sport === 'running' ? [w] : []
        )
        const runs = [
          ...input.recentRuns.map(({ on, minutes }) => ({ on, minutes })),
          ...planned.map(({ date, minutes }) => ({ on: date, minutes })),
        ]
        for (const run of planned) {
          const longest = Math.max(
            0,
            ...runs
              .filter(({ on }) => {
                const days = dayNumber(run.date) - dayNumber(on)
                return days >= 1 && days <= 30
              })
              .map(({ minutes }) => minutes)
          )
          expect(run.minutes).toBeGreaterThanOrEqual(30)
          if (run.kind !== 'hard' || run.minutes > 50)
            expect(run.minutes).toBeLessThanOrEqual(Math.max(30, 1.1 * longest))
        }
      }),
      RUNS
    )
  })

  it('grows the long run towards an A half marathon or marathon, longest in Peak and never past half of the running unless its easy runs are full', async () => {
    let grew = 0
    await fc.assert(
      fc.property(inputs, fc.constantFrom(21_097, 42_195), (made, meters) => {
        const input: PlanInput = {
          ...made,
          recentRuns: made.recentRuns ?? [],
          // A ride can take the day an easy run would have had, which leaves the long run more or less.
          sports: ['running'],
          interruptions: [],
          goalEvents: [
            {
              id: 'race',
              name: 'Race',
              date: dayOf(dayNumber(made.startsOn) + 140),
              sport: 'running',
              distanceMeters: meters,
              priority: 'A',
              minimumTarget: { kind: 'finish' },
              stretchTarget: null,
            },
          ],
        }
        const build = planSeason(input)
          .phases.filter(({ kind }) => kind !== 'recovery')
          .map(({ kind, weeks }) => ({
            kind,
            weeks: weeks.flatMap((week) => {
              const runs = week.workouts.filter((w) => w.sport === 'running')
              const long = runs.find((w) => w.kind === 'long')
              const easy = runs.filter((w) => w.kind === 'easy').map(minutesOf)
              const all = runs.reduce((sum, w) => sum + minutesOf(w), 0)
              return long === undefined || week.kind === 'recovery'
                ? []
                : [
                    {
                      long: minutesOf(long),
                      easy,
                      all,
                      codes: codesOf(long.reasons),
                    },
                  ]
            }),
          }))
        const of = (...kinds: string[]) =>
          build
            .filter(({ kind }) => kinds.includes(kind))
            .flatMap((p) => p.weeks)
        const before = Math.max(0, ...of('base', 'build').map((w) => w.long))
        const enough = meters === 42_195 ? 135 : 90
        for (const { long, easy, all, codes } of of('peak')) {
          if (long >= Math.max(before, enough)) grew += 1
          // Shorter only where the Week's running, the limit on one run or the shortest easy runs leave no more.
          else
            expect(
              long > all / 2 - 10 ||
                codes.includes('run-capped') ||
                easy.every((minutes) => minutes < 40),
              `a long run of ${long} beside ${easy.join(' ')} of ${all}, before ${before}`
            ).toBe(true)
        }
        // The Taper eases: no longer than a run of the weeks before it, a hard one of 80 minutes at most.
        const longest = Math.max(80, before, ...of('peak').map((w) => w.long))
        for (const { long } of of('taper'))
          expect(long).toBeLessThanOrEqual(longest)
        for (const { long, easy, all } of of('base', 'build', 'peak'))
          if (all >= 105 && easy.some((minutes) => minutes < 75))
            // Each easy run is rounded to five minutes, and what that leaves goes to the long run.
            expect(long).toBeLessThanOrEqual(
              all / 2 + Math.max(5, 2.5 * easy.length)
            )
      }),
      RUNS
    )
    expect(grew).toBeGreaterThan(100)
  })

  it('keeps hard days, long days and Goal Events apart, and the opener before its Goal Event', async () => {
    await fc.assert(
      fc.property(inputs, (input) => {
        const plan = planSeason(input)
        const workouts = workoutsOf(plan)
        const daysOf = (kind: string) =>
          new Set(
            workouts
              .filter((w) => w.kind === kind)
              .map((w) => dayNumber(w.date))
          )
        const hard = [...daysOf('hard')].toSorted((a, b) => a - b)
        const long = daysOf('long')
        const events = daysOf('goal-event')
        hard
          .slice(1)
          .forEach((n, i) =>
            expect(n - (hard[i] ?? 0)).toBeGreaterThanOrEqual(2)
          )
        for (const n of hard) {
          expect(events.has(n - 1) || events.has(n + 1)).toBe(false)
          expect(long.has(n - 1)).toBe(false)
        }
        for (const week of weeksOf(plan).filter((w) => w.kind === 'event')) {
          const event = week.workouts.findLast((w) => w.kind === 'goal-event')
          for (const w of week.workouts)
            if (w.kind === 'hard' && event !== undefined)
              expect(w.date < event.date).toBe(true)
        }
      }),
      RUNS
    )
  })

  it('plans no running in the days after a running Goal Event', async () => {
    const restAfter = (event: GoalEvent) =>
      event.priority === 'C'
        ? 1
        : event.distanceMeters >= 42_000
          ? 7
          : event.distanceMeters >= 21_000
            ? 4
            : 2
    await fc.assert(
      fc.property(inputs, (input) => {
        const plan = planSeason(input)
        const races = plannedEvents(input, plan).filter(
          (event) => event.sport === 'running'
        )
        for (const workout of trainingOf(plan)) {
          if (workout.sport !== 'running') continue
          for (const race of races) {
            const after = dayNumber(workout.date) - dayNumber(race.date)
            expect(after >= 1 && after <= restAfter(race)).toBe(false)
          }
        }
      }),
      RUNS
    )
  })

  it('restarts easy: nothing hard after time off, and nothing long or strength after an illness, injury or surgery', async () => {
    await fc.assert(
      fc.property(inputs, (input) => {
        const workouts = trainingOf(planSeason(input))
        for (const each of input.interruptions) {
          if (each.endsOn === null) continue
          const end = dayNumber(each.endsOn)
          const medical =
            each.type !== 'holiday' &&
            each.type !== 'travel' &&
            each.type !== 'busy'
          const length = end - dayNumber(each.startsOn) + 1
          const eases = each.type !== 'busy' || each.easeBack === true
          const days = medical ? 7 : eases && length >= 3 ? 3 : 0
          for (const workout of workouts) {
            const after = dayNumber(workout.date) - end
            if (after < 1 || after > days) continue
            expect(workout.kind).not.toBe('hard')
            if (medical) expect(workout.kind).not.toMatch(/long|strength/)
          }
        }
      }),
      RUNS
    )
  })

  it('plans no long session before a B race in its Week', async () => {
    await fc.assert(
      fc.property(inputs, (input) => {
        const plan = planSeason(input)
        const races = plannedEvents(input, plan).filter(
          (event) => event.priority === 'B'
        )
        for (const workout of trainingOf(plan)) {
          if (workout.kind !== 'long') continue
          const n = dayNumber(workout.date)
          for (const race of races) {
            const day = dayNumber(race.date)
            expect(n < day && n >= day - weekdayIndex(day)).toBe(false)
          }
        }
      }),
      RUNS
    )
  })

  it('gives a Week the Training Load and minutes of its own Workouts, never what was done before the plan', async () => {
    await fc.assert(
      fc.property(inputs, (input) => {
        for (const week of weeksOf(planSeason(input))) {
          const training = week.workouts.filter((w) => w.kind !== 'goal-event')
          expect(week.trainingLoad).toBe(
            training.reduce((sum, w) => sum + w.trainingLoad, 0)
          )
          expect(week.minutes).toBe(
            training.reduce((sum, w) => sum + w.minutes, 0)
          )
        }
      }),
      RUNS
    )
  })

  it('stays within the Athlete’s days, double days, hours and gym', async () => {
    await fc.assert(
      fc.property(inputs, (input) => {
        const { availability } = input
        const plan = planSeason(input)
        for (const week of weeksOf(plan)) {
          expect(week.minutes).toBeLessThanOrEqual(
            availability.hoursPerWeek * 60
          )
          expect(countedLoad(week)).toBeLessThanOrEqual(
            Math.max(week.ceiling, doneOf(week))
          )
        }
        const sportDays = trainingOf(plan).flatMap((w) =>
          w.kind === 'easy' || w.kind === 'long' ? [`${w.date} ${w.sport}`] : []
        )
        expect(new Set(sportDays).size).toBe(sportDays.length)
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

  it('says a long session was too short with the easy time the Week holds for its Sport, which is under its least', async () => {
    await fc.assert(
      fc.property(inputs, (input) => {
        for (const week of weeksOf(planSeason(input)))
          for (const { code, params } of week.reasons)
            if (code === 'long-too-short') {
              expect(params.minutes).toBeLessThan(Number(params.least))
              expect(params.minutes).toBe(
                week.workouts.reduce(
                  (sum, w) =>
                    w.kind === 'easy' && w.sport === params.sport
                      ? sum + w.minutes
                      : sum,
                  0
                )
              )
            }
      }),
      RUNS
    )
  })

  it('calls a long session the long session of its Week only at its least, and counts the hard sessions its Week holds in day order', async () => {
    await fc.assert(
      fc.property(inputs, (input) => {
        for (const week of weeksOf(planSeason(input))) {
          const hard = week.workouts.filter((w) => w.kind === 'hard')
          for (const w of week.workouts) {
            const codes = w.reasons.map(({ code }) => code)
            if (w.kind === 'long') {
              const least = LONG_LEAST_MINUTES[w.sport]
              expect(codes.includes('long-session')).toBe(w.minutes >= least)
              if (w.minutes < least)
                expect(
                  w.reasons.find(({ code }) => code === 'long-session-trimmed')
                    ?.params.least
                ).toBe(least)
            }
            for (const { code, params } of w.reasons)
              if (code === 'hard-session') {
                expect(params.of).toBe(hard.length)
                expect(params.number).toBe(hard.indexOf(w) + 1)
              }
          }
        }
      }),
      RUNS
    )
  })

  it('gives strength the reason its day has as the Week ends', async () => {
    await fc.assert(
      fc.property(inputs, (input) => {
        const workouts = workoutsOf(planSeason(input))
        const daysOf = (kind: string) =>
          new Set(
            workouts.flatMap((w) =>
              w.kind === kind ? [dayNumber(w.date)] : []
            )
          )
        const hard = daysOf('hard')
        const long = daysOf('long')
        const events = daysOf('goal-event')
        for (const w of workouts) {
          const day = dayNumber(w.date)
          const codes = w.reasons.map(({ code }) => code)
          if (codes.includes('strength-on-hard-day'))
            expect(hard.has(day)).toBe(true)
          if (codes.includes('strength-before-long-session'))
            expect(long.has(day + 1)).toBe(true)
          if (codes.includes('strength-away-from-key-days'))
            expect(
              [hard, long, events].some(
                (days) => days.has(day) || days.has(day + 1)
              )
            ).toBe(false)
        }
      }),
      RUNS
    )
  })

  it('keeps a Workout in a Week with a day the Athlete trains, or says why it holds none', async () => {
    await fc.assert(
      fc.property(inputs, (input) => {
        const plan = planSeason(input)
        // With no Sport known the season says so once, and holds nothing.
        if (plan.tradeOffs.some(({ code }) => code === 'no-sport-known')) return
        for (const week of weeksOf(plan)) {
          if (week.workouts.length > 0) continue
          const monday = dayNumber(week.startsOn)
          const free = Array.from({ length: 7 }, (_, i) =>
            dayOf(monday + i)
          ).filter(
            (date) =>
              date >= input.startsOn &&
              input.availability.preferredDays.some(
                (d) => d.day === WEEKDAYS[weekdayIndex(dayNumber(date))]
              ) &&
              !input.interruptions.some((each) => covers(each, date))
          )
          if (free.length === 0) continue
          expect(
            week.reasons.map(({ code }) => code),
            `${week.startsOn} is empty with ${free.join(', ')} free`
          ).toContain('no-session-fits')
        }
      }),
      RUNS
    )
  })

  it('never leaves a Week with strength alone, or empty, where riding or running could have had its time', async () => {
    await fc.assert(
      fc.property(inputs, (input) => {
        const weeks = weeksOf(planSeason(input))
        const bare = weeks.filter(({ workouts }) =>
          workouts.every(({ kind }) => kind === 'strength')
        )
        const madeWay = weeks.filter(({ reasons }) =>
          reasons.some(({ code }) => code === 'strength-made-way')
        )
        if (bare.length + madeWay.length === 0) return
        const withoutGym = new Map(
          weeksOf(
            planSeason({
              ...input,
              availability: { ...input.availability, gymAccess: false },
            })
          ).map((week) => [week.startsOn, week])
        )
        // Compared only where the same Week aims at the same load without a gym, so it was filled from the same request but for strength.
        const sameWithoutGym = (week: Week) => {
          const without = withoutGym.get(week.startsOn)
          return without?.target === week.target &&
            without.ceiling === week.ceiling &&
            // The runs before it say how long its own may be.
            input.recentRuns === undefined
            ? without
            : undefined
        }
        const sessions = (week: Week) =>
          week.workouts.map((w) =>
            w.kind === 'goal-event' ? w.kind : `${w.kind} ${w.minutes}`
          )
        for (const week of bare)
          expect(
            // The one shortest session a Week keeps rather than none, which strength alone stands in for.
            sameWithoutGym(week)?.workouts.filter(
              ({ kind, reasons }) =>
                kind !== 'strength' &&
                !reasons.some(({ code }) => code === 'shortest-session')
            ) ?? [],
            `${week.startsOn} holds no riding or running`
          ).toEqual([])
        // Strength made way only for the Week a gym would not have changed, which holds riding or running.
        for (const week of madeWay) {
          const without = sameWithoutGym(week)
          if (without !== undefined)
            expect(sessions(week), `${week.startsOn} made way`).toEqual(
              sessions(without)
            )
          expect(
            sessions(week).length,
            `${week.startsOn} made way`
          ).toBeGreaterThan(0)
        }
      }),
      RUNS
    )
  })

  it('keeps strength off the day before a hard session or a Goal Event, across the end of a Week too', async () => {
    await fc.assert(
      fc.property(inputs, (input) => {
        const workouts = workoutsOf(planSeason(input))
        const key = new Set(
          workouts.flatMap((w) =>
            w.kind === 'hard' || w.kind === 'goal-event'
              ? [dayNumber(w.date)]
              : []
          )
        )
        for (const w of workouts)
          if (w.kind === 'strength')
            expect(key.has(dayNumber(w.date) + 1), `${w.date} strength`).toBe(
              false
            )
      }),
      RUNS
    )
  })

  it('says why a Week that would hold strength has none, with one reason that is true, unless it is fully off', async () => {
    // Bodyweight strength the Athlete chose as well as strength a gym brings, and pain as well as time off.
    const chosen = inputs.chain((input) =>
      fc
        .record({
          sports: fc.option(
            fc.constantFrom<PlanInput['sports']>(
              ['running', 'strength'],
              ['cycling', 'strength'],
              ['running', 'cycling', 'strength'],
              ['running']
            ),
            { nil: undefined }
          ),
          pain: fc.array(fc.boolean(), {
            minLength: input.interruptions.length,
            maxLength: input.interruptions.length,
          }),
        })
        .map(({ sports, pain }) => ({
          ...input,
          ...(sports === undefined ? {} : { sports }),
          interruptions: input.interruptions.map((each, i) =>
            pain[i] === true ? { ...each, type: 'pain' as const } : each
          ),
        }))
    )
    await fc.assert(
      fc.property(chosen, (input) => {
        const plansStrength =
          input.sports === undefined
            ? input.availability.gymAccess
            : input.sports.includes('strength')
        const start = dayNumber(input.startsOn)
        const weekdayOf = (n: number) => WEEKDAYS[weekdayIndex(n)]
        const preferred = (n: number) =>
          n >= start &&
          input.availability.preferredDays.some(
            ({ day }) => day === weekdayOf(n)
          )
        const double = (n: number) =>
          input.availability.doubleDays.some((day) => day === weekdayOf(n))
        const off = (n: number) =>
          input.interruptions.some(
            (each) =>
              covers(each, dayOf(n)) &&
              (each.endsOn === null ||
                each.restriction === null ||
                each.restriction === 'no-training')
          )
        const plan = planSeason(input)
        // A race on the next Week's Monday keeps strength off this Sunday too.
        const races = new Set(
          workoutsOf(plan).flatMap((w) =>
            w.kind === 'goal-event' ? [dayNumber(w.date)] : []
          )
        )
        for (const week of weeksOf(plan)) {
          const monday = dayNumber(week.startsOn)
          const days = [0, 1, 2, 3, 4, 5, 6].map((i) => monday + i)
          const on = (n: number, ...kinds: string[]) =>
            week.workouts.some(
              (w) => dayNumber(w.date) === n && kinds.includes(w.kind)
            )
          const has = (code: string) =>
            week.reasons.some((each) => each.code === code)
          const left = week.reasons.filter(({ code }) =>
            STRENGTH_LEFT_OUT.includes(code)
          )
          const wouldHold =
            plansStrength &&
            week.kind !== 'event' &&
            week.kind !== 'after-event' &&
            !week.workouts.some((w) => w.kind === 'strength') &&
            !days.every((n) => !preferred(n) || off(n))
          expect(left.length, `${week.startsOn} reasons`).toBe(
            wouldHold ? 1 : 0
          )
          const [why] = left
          if (why?.code === 'strength-no-room') {
            for (const n of days)
              if (preferred(n))
                expect(
                  on(n, 'long', 'goal-event') ||
                    (on(n, 'hard') && !double(n)) ||
                    (n < monday + 6 && on(n + 1, 'hard')) ||
                    races.has(n + 1),
                  `${week.startsOn} no room on ${dayOf(n)}`
                ).toBe(true)
            expect(why.params.from, `${week.startsOn} from`).toBe(
              monday < start ? weekdayOf(start) : undefined
            )
          }
          // A day time off took that strength could otherwise have had makes time off the reason, unless strength found a day and a trim, or the riding and running it made way for, took it.
          const away = days.some(
            (n) =>
              preferred(n) &&
              input.interruptions.some((each) => covers(each, dayOf(n))) &&
              !on(n, 'hard', 'long', 'goal-event') &&
              !((n < monday + 6 && on(n + 1, 'hard')) || races.has(n + 1))
          )
          if (
            away &&
            why !== undefined &&
            why.code !== 'strength-trimmed' &&
            why.code !== 'strength-made-way'
          )
            expect(
              ['strength-time-off', 'strength-around-goal-event'],
              `${week.startsOn} time off first`
            ).toContain(why.code)
          // A day strength could take: before a long session, or one the hard-share cap freed.
          if (why?.code === 'strength-turned-back')
            expect(
              days.some(
                (n) =>
                  preferred(n) &&
                  !input.interruptions.some((each) => covers(each, dayOf(n))) &&
                  !on(n, 'long', 'goal-event') &&
                  (on(n, 'hard')
                    ? double(n)
                    : !(
                        (n < monday + 6 && on(n + 1, 'hard')) ||
                        races.has(n + 1)
                      ))
              ),
              `${week.startsOn} turned back`
            ).toBe(true)
          if (why?.code === 'strength-time-off') {
            const id = why.params.interruption ?? why.params.pain
            // Of its kind, inside the Week or the easy days back after it; shrinking can give two the same id.
            expect(
              input.interruptions.some(
                (each) =>
                  each.id === id &&
                  each.type === why.params.kind &&
                  dayNumber(each.startsOn) <= monday + 6 &&
                  (each.endsOn === null ||
                    dayNumber(each.endsOn) >= monday - 28)
              ),
              `${week.startsOn} time off`
            ).toBe(true)
          }
          if (why?.code === 'strength-around-goal-event') {
            const event = input.goalEvents.find(
              ({ id }) => id === why.params.goalEvent
            )
            const date = dayNumber(event?.date ?? '')
            expect(
              date >= monday - 3 && date <= monday + 7,
              `${week.startsOn} around a race`
            ).toBe(true)
          }
          // Over the load limit when strength went means the Week was over it from the start; over the hours, that it then had more minutes than it may and now fits them.
          if (why?.code === 'strength-trimmed') {
            const { limit, minutes, most } = why.params
            expect(
              limit === 'load'
                ? has('trimmed-to-ceiling')
                : Number(minutes) > Number(most) &&
                    week.minutes <= Number(most) &&
                    Number(most) <= input.availability.hoursPerWeek * 60,
              `${week.startsOn} trimmed`
            ).toBe(true)
          }
        }
      }),
      RUNS
    )
  })

  it('never makes more than three loading Weeks in a row with the Weeks lived before a Draft started on any day', async () => {
    await fc.assert(
      fc.property(
        inputs,
        fc.integer({ min: 0, max: 3 }),
        fc.nat(),
        (input, loadingWeeksBefore, offset) => {
          const first = { ...input, loadingWeeksBefore }
          const plan = planSeason(first)
          const weeks = weeksOf(plan)
          const day = dayOf(
            dayNumber(input.startsOn) + (offset % (7 * weeks.length))
          )
          const again = weeksOf(
            planSeason({
              ...first,
              startsOn: day,
              loadingWeeksBefore: loadingWeeksUpTo(first, plan, day),
            })
          )
          const lived = weeks.filter(
            (week) => week.startsOn < (again[0]?.startsOn ?? '')
          )
          let row = loadingWeeksBefore
          for (const week of [...lived, ...again]) {
            row =
              week.kind === 'loading' &&
              !week.reasons.some(({ code }) => code === 'rest-already-taken')
                ? row + 1
                : 0
            expect(row).toBeLessThanOrEqual(3)
          }
        }
      ),
      RUNS
    )
  })

  // The two hard sessions of each Week of Build, or none where it has fewer or time off made a recovery Week a loading one.
  const buildPairs = (plan: SeasonPlan) =>
    plan.phases
      .filter(({ kind }) => kind === 'build')
      .map(({ weeks }) =>
        weeks.map((week) => {
          const hard = week.workouts.flatMap((w) =>
            w.kind === 'hard' ? [w.template] : []
          )
          const rested = week.reasons.some(
            ({ code }) => code === 'rest-already-taken'
          )
          return {
            on: week.startsOn,
            pair: hard.length === 2 && !rested ? hard.toSorted().join() : null,
            vo2maxShare: vo2maxShareOf(week),
          }
        })
      )
  const vo2maxShareOf = ({ workouts }: Week) => {
    const runs = workouts.flatMap((w) =>
      w.kind !== 'goal-event' && w.sport === 'running' ? [w] : []
    )
    const work = runs.flatMap((w) =>
      w.kind === 'hard' && w.template === 'vo2max-run' && 'repeats' in w.main
        ? [w.main.repeats * w.main.work.minutes]
        : []
    )
    return (work[0] ?? 0) / (runs.reduce((sum, w) => sum + w.minutes, 0) || 1)
  }
  const TURNS = ['threshold-ride,vo2max-run', 'threshold-run,vo2max-ride']
  const isTurn = (pair: string | null | undefined) => TURNS.includes(pair ?? '')
  const twoSports = inputs.map((input) => ({
    ...input,
    sports: ['running', 'cycling'] as const,
  }))

  it('gives two Sports one threshold and one VO2max session in a loading Week of Build, swapped the next, or threshold in both', async () => {
    let swapped = 0
    await fc.assert(
      fc.property(twoSports, (input) => {
        for (const weeks of buildPairs(planSeason(input)))
          weeks.forEach(({ pair, vo2maxShare }, i) => {
            expect(vo2maxShare).toBeLessThanOrEqual(0.08)
            if (pair === null) return
            expect([...TURNS, 'threshold-ride,threshold-run']).toContain(pair)
            const before = weeks[i - 1]?.pair
            if (!isTurn(pair) || !isTurn(before)) return
            expect(pair).not.toBe(before)
            swapped++
          })
      }),
      RUNS
    )
    expect(swapped).toBeGreaterThan(0)
  })

  it('swaps the turns across a recovery Week too', () => {
    const plan = planSeason(SCENARIOS['two-a-events'] as PlanInput)
    expect(buildPairs(plan)[0]?.map(({ pair }) => pair)).toEqual([
      null,
      TURNS[1],
      TURNS[0],
      TURNS[1],
      null,
      TURNS[0],
      TURNS[1],
      TURNS[0],
    ])
  })

  it.each(['two-event', 'two-a-events'])(
    'never swaps a Week’s turn in the %s plan drafted again on any day of Build',
    (scenario) => {
      const input = SCENARIOS[scenario] as PlanInput
      const plan = planSeason(input)
      const was = new Map(
        buildPairs(plan)
          .flat()
          .map(({ on, pair }) => [on, pair])
      )
      const kept = plan.phases
        .filter(({ kind }) => kind === 'build')
        .flatMap(({ weeks }) => weeks)
        .flatMap(({ startsOn: monday }) =>
          [0, 1, 2, 3, 4, 5, 6].map((n) => dayOf(dayNumber(monday) + n))
        )
        .flatMap((day) => {
          // The Athlete did what was planned, so the Draft goes on from the same training.
          const done = trainingOf(plan).filter(({ date }) => date < day)
          const again = planSeason({
            ...input,
            startsOn: day,
            loadingWeeksBefore: loadingWeeksUpTo(input, plan, day),
            recentActivities: [
              ...input.recentActivities,
              ...done.map((w) => ({ ...w, on: w.date })),
            ],
            recentRuns: [
              ...(input.recentRuns ?? []),
              ...done
                .filter(({ sport }) => sport === 'running')
                .map(({ date, minutes }) => ({ on: date, minutes })),
            ],
          })
          return buildPairs(again)
            .flat()
            .filter(({ on, pair }) => isTurn(pair) && isTurn(was.get(on)))
            .map(({ on, pair }) => ({ day, on, pair, was: was.get(on) }))
        })
      expect(kept.length).toBeGreaterThan(20)
      expect(kept.filter((each) => each.pair !== each.was)).toEqual([])
    }
  )

  it('plans mobility only into what a Week leaves, keeping every other Workout as without it, and says why a Week has none', async () => {
    const chosen = fc.subarray(['running', 'cycling', 'strength'] as const, {
      minLength: 1,
    })
    await fc.assert(
      fc.property(inputs, chosen, (input, sports) => {
        const without = planSeason({ ...input, sports })
        const plan = planSeason({ ...input, sports: [...sports, 'mobility'] })
        expect(checkChange(input, without, plan)).toEqual([])
        weeksOf(plan).forEach((week, i) => {
          const before = weeksOf(without)[i]
          const mobility = week.workouts.filter((w) => w.kind === 'mobility')
          expect(week.workouts.filter((w) => w.kind !== 'mobility')).toEqual(
            before?.workouts
          )
          expect(week.trainingLoad).toBe(before?.trainingLoad)
          expect(mobility.length).toBeLessThanOrEqual(2)
          for (const { date } of mobility)
            expect(
              week.workouts.every(
                (w) =>
                  w.date !== date || w.kind === 'easy' || w.kind === 'mobility'
              )
            ).toBe(true)
          // Silent only in a Week with no day the Athlete trains, which holds no training either.
          const said = codesOf(week.reasons).includes('mobility-no-room')
          if (mobility.length > 0 || said)
            expect(said).toBe(mobility.length === 0)
          else
            expect(week.workouts.every((w) => w.kind === 'goal-event')).toBe(
              true
            )
        })
      }),
      { ...RUNS, numRuns: 200 }
    )
  })

  it('makes a plan its own checks find nothing wrong with, so a change is judged only by what it breaks', async () => {
    await fc.assert(
      fc.property(inputs, (input) => {
        const plan = planSeason(input)
        expect(checkChange(input, { ...plan, phases: [] }, plan)).toEqual([])
      }),
      RUNS
    )
  })

  it('gives the same plan for the same inputs, in whatever order the lists arrive', async () => {
    await fc.assert(
      fc.property(reordered, ([input, again]) => {
        const plan = planSeason(input)
        const replanned = planSeason(again)
        // toEqual took a third of the run, so it only shows a difference found.
        if (!isDeepStrictEqual(replanned, plan)) expect(replanned).toEqual(plan)
      }),
      RUNS
    )
  })
})
