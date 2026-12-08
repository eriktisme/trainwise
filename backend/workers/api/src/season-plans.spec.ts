import { SeasonPlans } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import {
  keyedWorkoutsOf,
  type SeasonPlanVersion,
  workoutIdOf,
} from '@/domain/contexts/planning'
import { planSeason } from '@/domain/engine'
import { SCENARIOS } from '@/domain/engine/golden/scenarios'

import { seasonPlansForPhone } from './season-plans'

const versionOf = (scenario: string, id: string): SeasonPlanVersion => {
  const input = SCENARIOS[scenario]
  if (input === undefined) throw new Error(`No scenario ${scenario}.`)
  const plan = planSeason(input)
  return {
    id,
    basedOnId: null,
    engineVersion: plan.engineVersion,
    input,
    plan,
    draftedAt: new Date('2026-12-01T08:00:00Z'),
  }
}

const CURRENT = '01936f6e-4c3a-7d2b-9a41-5e2f8c1b0a77'
const DRAFT = '01936f6e-4c3a-7d2b-9a41-5e2f8c1b0a78'
const ATHLETE = '01936f6e-4c3a-7d2b-9a41-5e2f8c1b0a79'

describe('the Season Plan an Update carries', () => {
  // Every page carries both, so a long season must not make each Update heavy; a Draft usually re-plans the same season.
  it.each(Object.keys(SCENARIOS))(
    'fits the %s season, as current and as Draft, in under 100 KB',
    (scenario) => {
      const sent = seasonPlansForPhone(
        {
          current: {
            ...versionOf(scenario, CURRENT),
            approvedAt: new Date('2026-12-02T08:00:00Z'),
          },
          draft: versionOf(scenario, DRAFT),
        },
        ATHLETE
      )

      expect(SeasonPlans.parse(sent)).toEqual(sent)
      expect(JSON.stringify(sent).length).toBeLessThan(100_000)
    }
  )

  it("keeps each Workout's sets, Zone and Goal Event, so the week reads as the engine planned it", () => {
    const { current } = seasonPlansForPhone(
      {
        current: { ...versionOf('two-event', CURRENT), approvedAt: new Date() },
        draft: null,
      },
      ATHLETE
    )
    const workouts =
      current?.phases.flatMap((phase) =>
        phase.weeks.flatMap((week) => week.workouts)
      ) ?? []
    const engine = SCENARIOS['two-event']?.goalEvents ?? []

    expect(
      workouts.some(
        (each) => each.intervals !== null && each.intervals.repeats > 1
      )
    ).toBe(true)
    expect(
      workouts
        .filter(
          (each) => each.kind !== 'strength' && each.kind !== 'goal-event'
        )
        .every((each) => each.zone !== null)
    ).toBe(true)
    expect(
      workouts.flatMap((each) =>
        each.goalEventId === null ? [] : [each.goalEventId]
      )
    ).toEqual(engine.map(({ id }) => id))
  })

  it('names each Workout by the ID an Activity matched to it carries', () => {
    const version = versionOf('two-event', CURRENT)
    const { current } = seasonPlansForPhone(
      { current: { ...version, approvedAt: new Date() }, draft: null },
      ATHLETE
    )
    const sent = current?.phases.flatMap((phase) =>
      phase.weeks.flatMap((week) => week.workouts.map(({ id }) => id))
    )

    expect(sent).toEqual(
      keyedWorkoutsOf(version.plan).map(({ key }) => workoutIdOf(ATHLETE, key))
    )
  })

  it("carries each strength Workout's exercises, and none for one stored before they were structured", () => {
    const version = versionOf('two-event', CURRENT)
    const strengthOf = (plan: SeasonPlanVersion['plan']) => {
      const { current } = seasonPlansForPhone(
        {
          current: { ...version, plan, approvedAt: new Date() },
          draft: null,
        },
        ATHLETE
      )
      return (
        current?.phases.flatMap((phase) =>
          phase.weeks.flatMap((week) =>
            week.workouts
              .filter((each) => each.kind === 'strength')
              .map((each) =>
                each.exerciseList === undefined
                  ? undefined
                  : current.exerciseLists?.[each.exerciseList]
              )
          )
        ) ?? []
      )
    }
    // An engine before 1.3.0 stored them as text, as the oldest Versions still hold them.
    const legacy = {
      ...version.plan,
      phases: version.plan.phases.map((phase) => ({
        ...phase,
        weeks: phase.weeks.map((week) => ({
          ...week,
          workouts: week.workouts.map((each) =>
            each.kind === 'strength'
              ? { ...each, exercises: ['back squat 3x6'] as unknown as [] }
              : each
          ),
        })),
      })),
    }

    const [first] = strengthOf(version.plan)
    expect(first?.[0]).toEqual({
      exercise: 'back-squat',
      sets: 3,
      reps: 6,
      seconds: null,
      eachSide: false,
      restSeconds: 180,
      kilograms: null,
      repsInReserve: 2,
    })
    expect(strengthOf(legacy)).toEqual(
      strengthOf(version.plan).map(() => undefined)
    )
  })
})
