import { gzipSync } from 'node:zlib'

import { SeasonPlans, WEEK_REASONS_FOR_PHONE } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import {
  keyedWorkoutsOf,
  type SeasonPlanVersion,
  workoutIdOf,
} from '@/domain/contexts/planning'
import { type PlanInput, planSeason } from '@/domain/engine'
import { SCENARIOS } from '@/domain/engine/golden/scenarios'

import { seasonPlansForPhone } from './season-plans'

// The longest golden season, its last Goal Event moved to the end of the year, so the season runs 52 weeks.
const oneYear = (): PlanInput => {
  const input = SCENARIOS['two-event']
  if (input === undefined) throw new Error('No scenario two-event.')
  const last = input.goalEvents.length - 1
  return {
    ...input,
    goalEvents: input.goalEvents.map((event, at) =>
      at === last ? { ...event, date: '2027-12-26' } : event
    ),
  }
}

const SEASONS: Readonly<Record<string, PlanInput>> = {
  ...SCENARIOS,
  'one-year': oneYear(),
}

const versionOf = (scenario: string, id: string): SeasonPlanVersion => {
  const input = SEASONS[scenario]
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
  // Every page carries both, so a long season must not make each Update heavy; Cloudflare gzips JSON for a phone that accepts it, so the budget counts what crosses the wire.
  it.each(Object.keys(SEASONS))(
    'fits the %s season, as current and as Draft, in under 100 KB gzipped',
    (scenario) => {
      const sent = seasonPlansForPhone(
        {
          current: {
            ...versionOf(scenario, CURRENT),
            approvedAt: new Date('2026-12-02T08:00:00Z'),
          },
          draft: { ...versionOf(scenario, DRAFT), changes: [] },
        },
        ATHLETE
      )

      expect(SeasonPlans.parse(sent)).toEqual(sent)
      expect(gzipSync(JSON.stringify(sent)).length).toBeLessThan(100_000)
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

  it.each(Object.keys(SCENARIOS))(
    "reads back every run's and ride's steps of the %s season as the engine planned them",
    (scenario) => {
      const version = versionOf(scenario, CURRENT)
      const { current } = seasonPlansForPhone(
        { current: { ...version, approvedAt: new Date() }, draft: null },
        ATHLETE
      )
      const sent =
        current?.phases.flatMap((phase) =>
          phase.weeks.flatMap((week) => week.workouts)
        ) ?? []
      // How the phone reads them: a set's work step repeats, its recovery once fewer.
      const readBack = sent.map((workout) =>
        workout.steps?.map((at) => {
          const step = current?.steps?.[at]
          const repeats = workout.intervals?.repeats ?? 1
          return {
            kind: step?.kind,
            minutes: step?.minutes ?? workout.minutes,
            intensity: step?.intensity,
            repeats:
              step?.kind === 'work'
                ? repeats
                : step?.kind === 'recovery'
                  ? repeats - 1
                  : 1,
          }
        })
      )
      const planned = keyedWorkoutsOf(version.plan).map(({ workout }) => {
        if (
          workout.kind === 'strength' ||
          workout.kind === 'mobility' ||
          workout.kind === 'goal-event'
        )
          return undefined
        const { warmUp, main, coolDown } = workout
        const middle =
          'repeats' in main
            ? [
                { ...main.work, repeats: main.repeats },
                ...(main.recovery === null || main.repeats < 2
                  ? []
                  : [{ ...main.recovery, repeats: main.repeats - 1 }]),
              ]
            : [{ ...main, repeats: 1 }]
        return [
          ...(warmUp === null ? [] : [{ ...warmUp, repeats: 1 }]),
          ...middle,
          ...(coolDown === null ? [] : [{ ...coolDown, repeats: 1 }]),
        ].map(({ kind, minutes, intensity, repeats }) => ({
          kind,
          minutes,
          intensity,
          repeats,
        }))
      })

      expect(planned.some((each) => (each?.length ?? 0) > 3)).toBe(true)
      expect(readBack).toEqual(planned)
    }
  )

  it.each(Object.keys(SCENARIOS))(
    "gives every step of the %s season its own bands from its Version's targets",
    (scenario) => {
      const version = versionOf(scenario, CURRENT)
      const { current } = seasonPlansForPhone(
        { current: { ...version, approvedAt: new Date() }, draft: null },
        ATHLETE
      )
      const targets = new Map(
        current?.targets?.map((each) => [
          `${each.sport}:${each.intensity}`,
          each,
        ])
      )
      const steps = keyedWorkoutsOf(version.plan).flatMap(({ workout }) =>
        workout.kind === 'easy' ||
        workout.kind === 'long' ||
        workout.kind === 'hard'
          ? [
              workout.warmUp,
              ...('repeats' in workout.main
                ? [workout.main.work, workout.main.recovery]
                : [workout.main]),
              workout.coolDown,
            ].flatMap((step) =>
              step === null ? [] : [{ sport: workout.sport, step }]
            )
          : []
      )

      expect(steps.length).toBeGreaterThan(0)
      for (const { sport, step } of steps) {
        const { power, pace, heartRate, zone } = step.targets
        expect(targets.get(`${sport}:${step.intensity}`)).toEqual({
          sport,
          intensity: step.intensity,
          zone: zone?.number ?? null,
          ...(power === null ? {} : { power }),
          ...(pace === null ? {} : { pace }),
          ...(heartRate === null ? {} : { heartRate }),
        })
      }
    }
  )

  it('gives a run kept from a Version with an older Threshold its own paces, and an older phone the new ones of every later run', () => {
    const input = SEASONS['two-event'] as PlanInput
    const older = planSeason(input)
    const newer = planSeason({
      ...input,
      thresholds: input.thresholds.map((each) =>
        each.thresholdPace === null
          ? each
          : { ...each, thresholdPace: each.thresholdPace * 1.05 }
      ),
    })
    const workoutsOf = (plan: typeof older) =>
      plan.phases.flatMap((phase) =>
        phase.weeks.flatMap((week) => week.workouts)
      )
    const firstRun = workoutsOf(older).find(
      (each) => each.sport === 'running' && each.kind !== 'goal-event'
    )
    // As approving on a begun day keeps that day from the earlier Version.
    const plan = {
      ...newer,
      phases: newer.phases.map((phase) => ({
        ...phase,
        weeks: phase.weeks.map((week) => ({
          ...week,
          workouts: week.workouts.map((each) =>
            each.date === firstRun?.date && each.sport === 'running'
              ? firstRun
              : each
          ),
        })),
      })),
    }
    const { current } = seasonPlansForPhone(
      {
        current: {
          ...versionOf('two-event', CURRENT),
          plan,
          approvedAt: new Date(),
        },
        draft: null,
      },
      ATHLETE
    )
    const sent =
      current?.phases.flatMap((phase) =>
        phase.weeks.flatMap((week) => week.workouts)
      ) ?? []
    // Each Workout's steps' paces, as a phone reads them: by a step's own `targets`, or as an older one does, the first for its Sport and intensity.
    const read = (own: boolean) =>
      sent.map(({ sport, steps }) =>
        (steps ?? []).map((at) => {
          const step = current?.steps?.[at]
          return own && step?.targets !== undefined
            ? current?.targets?.[step.targets]?.pace
            : current?.targets?.find(
                (each) =>
                  each.sport === sport && each.intensity === step?.intensity
              )?.pace
        })
      )
    const planned = workoutsOf(plan).map((workout) =>
      workout.kind === 'strength' ||
      workout.kind === 'mobility' ||
      workout.kind === 'goal-event'
        ? []
        : [
            workout.warmUp,
            ...('repeats' in workout.main
              ? [
                  workout.main.work,
                  ...(workout.main.recovery === null || workout.main.repeats < 2
                    ? []
                    : [workout.main.recovery]),
                ]
              : [workout.main]),
            workout.coolDown,
          ].flatMap((step) =>
            step === null ? [] : [step.targets.pace ?? undefined]
          )
    )
    const kept = sent.findIndex(
      ({ date, sport }) => date === firstRun?.date && sport === 'running'
    )
    const others = (paces: unknown[]) => paces.filter((_, at) => at !== kept)

    expect(read(true)).toEqual(planned)
    expect(others(read(false))).toEqual(others(planned))
    expect(read(false)[kept]).not.toEqual(planned[kept])
  })

  it.each(Object.keys(SCENARIOS))(
    "reads back every Workout's reasons of the %s season as the engine recorded them",
    (scenario) => {
      const version = versionOf(scenario, CURRENT)
      const { current } = seasonPlansForPhone(
        { current: { ...version, approvedAt: new Date() }, draft: null },
        ATHLETE
      )
      const readBack = current?.phases.flatMap((phase) =>
        phase.weeks.flatMap((week) =>
          week.workouts.map((workout) =>
            workout.reasons?.map((at) => current.reasons?.[at])
          )
        )
      )

      expect(readBack).toEqual(
        keyedWorkoutsOf(version.plan).map(({ workout }) =>
          workout.reasons.map(({ code, params }) => ({ code, params }))
        )
      )
    }
  )

  it('carries why a Week left out its long session or its strength, and none of its load limits', () => {
    const version = versionOf('chosen-sports', CURRENT)
    const { current } = seasonPlansForPhone(
      { current: { ...version, approvedAt: new Date() }, draft: null },
      ATHLETE
    )
    const sent = current?.phases.flatMap((phase) =>
      phase.weeks.flatMap((week) =>
        (week.reasons ?? []).map((at) => current.reasons?.[at])
      )
    )

    expect(sent).toEqual(
      version.plan.phases.flatMap((phase) =>
        phase.weeks.flatMap((week) =>
          week.reasons.filter(({ code }) =>
            (WEEK_REASONS_FOR_PHONE as readonly string[]).includes(code)
          )
        )
      )
    )
    expect(sent).toContainEqual({
      code: 'long-too-short',
      params: expect.objectContaining({ sport: expect.any(String) }),
    })
    expect(sent).toContainEqual({
      code: 'strength-time-off',
      params: expect.objectContaining({ kind: 'illness' }),
    })
  })

  it('leaves out why a Week holds no strength from an engine before 1.19.0, which often said so falsely, and keeps its other Week reasons', () => {
    const sentFrom = (engineVersion: string) => {
      const version = { ...versionOf('chosen-sports', CURRENT), engineVersion }
      const { current } = seasonPlansForPhone(
        { current: { ...version, approvedAt: new Date() }, draft: null },
        ATHLETE
      )
      return (
        current?.phases.flatMap((phase) =>
          phase.weeks.flatMap((week) =>
            (week.reasons ?? []).map((at) => current.reasons?.[at]?.code)
          )
        ) ?? []
      )
    }

    expect(sentFrom('1.18.0')).toContain('long-too-short')
    expect(
      sentFrom('1.18.0').some((code) => code?.startsWith('strength-'))
    ).toBe(false)
    expect(
      sentFrom('1.9.0').some((code) => code?.startsWith('strength-'))
    ).toBe(false)
    expect(sentFrom('1.19.0')).toContain('strength-time-off')
    expect(sentFrom('1.20.0')).toContain('strength-time-off')
    expect(sentFrom('2.0.0')).toContain('strength-time-off')
  })

  it('leaves out the reasons of a Workout an engine before 1.5.0 planned, whose Goal Event reason carried its name', () => {
    const version = versionOf('two-event', CURRENT)
    const older = {
      ...version.plan,
      phases: version.plan.phases.map((phase) => ({
        ...phase,
        weeks: phase.weeks.map((week) => ({
          ...week,
          workouts: week.workouts.map((each) => ({
            ...each,
            reasons: each.reasons.filter(({ code }) => code !== 'purpose'),
          })),
        })),
      })),
    }
    const { current } = seasonPlansForPhone(
      {
        current: { ...version, plan: older, approvedAt: new Date() },
        draft: null,
      },
      ATHLETE
    )

    expect(
      current?.phases.flatMap((phase) =>
        phase.weeks.flatMap((week) =>
          week.workouts.flatMap(({ reasons }) => reasons ?? [])
        )
      )
    ).toEqual([])
  })

  it("carries the Draft's trade-offs, so the phone can say what the season gave up", () => {
    const { draft } = seasonPlansForPhone(
      {
        current: null,
        draft: { ...versionOf('chosen-sports', DRAFT), changes: [] },
      },
      ATHLETE
    )

    expect(draft?.tradeOffs?.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        'goal-event-sport-added',
        'anchored-on-lower-priority',
      ])
    )
    expect(draft?.tradeOffs).toContainEqual({
      code: 'goal-event-sport-added',
      params: expect.objectContaining({ sport: 'cycling' }),
    })
    // Without a gym, strength comes as bodyweight rather than as a trade-off.
    expect(
      draft?.phases.some((phase) =>
        phase.weeks.some((week) =>
          week.workouts.some((workout) => workout.sport === 'strength')
        )
      )
    ).toBe(true)
    expect(draft?.tradeOffs?.map(({ code }) => code)).not.toContain(
      'strength-needs-gym'
    )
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

  it('carries how to fuel each run or ride longer than an hour, and nothing for the rest', () => {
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
    const fuelled = (each: (typeof workouts)[number]) =>
      each.fuelling?.map(({ code }) => code) ?? []

    const long = workouts.filter(
      (each) =>
        each.kind !== 'strength' &&
        each.kind !== 'goal-event' &&
        (each.minutes ?? 0) > 60
    )

    expect(long.length).toBeGreaterThan(0)
    expect(new Set(long.map((each) => fuelled(each).join(' ')))).toEqual(
      new Set(['meal-before carbohydrate-during drink-during recover-after'])
    )
    expect(
      workouts
        .filter(
          (each) =>
            each.kind === 'strength' ||
            each.kind === 'goal-event' ||
            (each.minutes ?? 0) <= 60
        )
        .flatMap(fuelled)
    ).toEqual([])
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
