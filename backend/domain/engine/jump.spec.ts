import { EXERCISES } from '@repo/strength'
import { describe, expect, it } from 'vitest'

import { history, input, interruption, trainingOf, weeksOf } from './examples'
import { exercisesOf } from './exercises'
import type { PainReport, PlanInput } from './inputs'
import { easePain } from './pain'
import type { SeasonPlan, StrengthWorkout } from './plan'
import { planSeason } from './plan-season'

const runner = (overrides: Partial<PlanInput> = {}): PlanInput =>
  input({
    availability: {
      ...input().availability,
      // Room for strength beside a hard run, so each Week holds it.
      doubleDays: ['tuesday', 'wednesday', 'thursday'],
      gymAccess: true,
    },
    recentActivities: history(300, ['running']),
    sports: ['running', 'strength'],
    ...overrides,
  })

const strengthIn = (plan: SeasonPlan): StrengthWorkout[] =>
  trainingOf(plan).filter((each) => each.kind === 'strength')

const keysOf = (workout: StrengthWorkout) =>
  (exercisesOf(workout) ?? []).map(({ exercise }) => exercise)

const jumpDays = (overrides: Partial<PlanInput> = {}) =>
  strengthIn(planSeason(runner(overrides)))
    .filter((each) => keysOf(each).includes('jump-squat'))
    .map(({ date }) => date)

const hevy = (key: 'jump-squat' | 'split-squat', type: string) => {
  const { name, hevyTemplateId, muscle, equipment } = EXERCISES[key]
  return {
    hevyTemplateId,
    title: name,
    type,
    primaryMuscleGroup: muscle,
    equipment,
  }
}
const SPLIT_SQUAT = hevy('split-squat', 'weight_reps')
const JUMP_SQUAT = hevy('jump-squat', 'reps_only')

describe('the jump', () => {
  it('takes the split squat’s place for a runner in Build’s loading Weeks alone, at most 24 reps, in the same minutes and load', () => {
    const plan = planSeason(runner())
    const loading = plan.phases.flatMap(({ kind, weeks }) =>
      weeks.map((week) => ({
        jumps: kind === 'build' && week.kind === 'loading',
        strength: week.workouts.filter((each) => each.kind === 'strength'),
      }))
    )
    const full = strengthIn(plan).filter(({ minutes }) => minutes === 45)

    expect(jumpDays().length).toBeGreaterThan(2)
    for (const { jumps, strength } of loading)
      for (const each of strength)
        expect(keysOf(each).includes('jump-squat')).toBe(jumps)
    for (const each of full)
      expect(
        keysOf(each).filter((key) => /^(jump|split)-squat$/.test(key))
      ).toHaveLength(1)
    expect(new Set(full.map(({ trainingLoad }) => trainingLoad)).size).toBe(1)
    const reps = full
      .flatMap((each) => exercisesOf(each) ?? [])
      .filter(({ exercise }) => exercise === 'jump-squat')
      .map(({ sets }) => sets.reduce((sum, set) => sum + (set.reps ?? 0), 0))
    expect(Math.max(...reps)).toBeLessThanOrEqual(24)
  })

  it('is left out at the gym for a rider, a full-body Strength Focus, and an Athlete who avoids it or likes the split squat', () => {
    const riders = {
      goalEvents: [],
      recentActivities: history(300, ['cycling']),
      sports: ['cycling', 'strength'] as const,
    }
    const preferring = (liked: object[], avoided: object[]) => ({
      exercisePreferences: { liked, avoided } as never,
    })
    const prefer = (liked: object[], avoided: object[]) =>
      jumpDays(preferring(liked, avoided))

    // Two rides in a season of Base hold no jump either, so the rider has a race to build for.
    const race = runner().goalEvents.map((each) => ({
      ...each,
      sport: 'cycling' as const,
      distanceMeters: 120_000,
    }))
    expect(jumpDays({ ...riders, goalEvents: race })).toEqual([])
    expect(jumpDays({ strengthFocus: 'full body' })).toEqual([])
    expect(prefer([], [JUMP_SQUAT])).toEqual([])
    // The split squat stays where the jump would have been.
    expect(
      strengthIn(planSeason(runner(preferring([], [JUMP_SQUAT]))))
        .filter(({ minutes }) => minutes === 45)
        .every((each) => keysOf(each).includes('split-squat'))
    ).toBe(true)
    expect(prefer([SPLIT_SQUAT], [])).toEqual([])
    expect(prefer([JUMP_SQUAT], [SPLIT_SQUAT])).toEqual(jumpDays())
  })

  it('waits out pain in the leg, an illness and the easy days after each, in a new plan and in the days eased at once', () => {
    const [, planned] = jumpDays()
    const day = (n: number) =>
      new Date(Date.parse(planned ?? '') + n * 86_400_000)
        .toISOString()
        .slice(0, 10)
    const report = (reportedOn: string): PainReport => ({
      id: 'shin',
      reportedOn,
      area: 'shin-calf',
      severity: 'moderate',
      changesMovement: false,
    })
    // Running is out for five days, so the session falls on the second easy day after them.
    const painReports = [report(day(-6))]
    const eased = easePain(
      runner({ painReports }),
      planSeason(runner()),
      'shin',
      { date: day(-6), begun: false }
    )?.changes.find(
      ({ before }) => before.kind === 'strength' && before.date === planned
    )

    const weekOf = (overrides: Partial<PlanInput>) =>
      weeksOf(planSeason(runner(overrides)))
        .findLast(({ startsOn }) => startsOn <= (planned ?? ''))
        ?.workouts.flatMap((each) =>
          each.kind === 'strength' ? [each.template] : []
        )

    expect(weekOf({})).toEqual(['strength-power'])
    expect(weekOf({ painReports })).toEqual(['strength-endurance'])
    expect(eased?.after).toMatchObject({
      template: 'strength-endurance',
      minutes: 45,
    })
    expect(
      weekOf({
        interruptions: [
          interruption({ type: 'illness', startsOn: day(-9), endsOn: day(-5) }),
        ],
      })
    ).not.toContain('strength-power')
    // The jump comes back once the easy days are over.
    expect(jumpDays({ painReports }).length).toBeGreaterThan(0)

    // Without a gym the Base session takes over, for each Strength Focus.
    for (const [strengthFocus, power, base] of [
      ['lower body', 'bodyweight-power', 'bodyweight-strength'],
      ['full body', 'bodyweight-full-body-power', 'bodyweight-full-body'],
    ] as const) {
      const home = {
        availability: { ...runner().availability, gymAccess: false },
        strengthFocus,
      }
      const before = planSeason(runner(home))
      const jump = strengthIn(before).find(({ date }) => date === planned)
      const after = easePain(runner({ ...home, painReports }), before, 'shin', {
        date: day(-6),
        begun: false,
      })?.changes.find(
        ({ before: was }) => was.kind === 'strength' && was.date === planned
      )?.after

      expect(weekOf(home)).toEqual([power])
      expect(weekOf({ ...home, painReports })).toEqual([base])
      expect(after).toMatchObject({
        template: base,
        minutes: jump?.minutes,
        trainingLoad: jump?.trainingLoad,
      })
    }
  })
})
