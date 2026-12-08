import { SeasonPlans } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import type { SeasonPlanVersion } from '@/domain/contexts/planning'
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

describe('the Season Plan an Update carries', () => {
  // Every page carries both, so a long season must not make each Update heavy.
  it('fits the longest golden season, current and Draft, in under 100 KB', () => {
    const sent = seasonPlansForPhone({
      current: {
        ...versionOf('two-event', CURRENT),
        approvedAt: new Date('2026-12-02T08:00:00Z'),
      },
      draft: versionOf('two-a-events', DRAFT),
    })

    expect(SeasonPlans.parse(sent)).toEqual(sent)
    expect(JSON.stringify(sent).length).toBeLessThan(100_000)
  })

  it("keeps each Workout's sets, Zone and Goal Event, so the week reads as the engine planned it", () => {
    const { current } = seasonPlansForPhone({
      current: { ...versionOf('two-event', CURRENT), approvedAt: new Date() },
      draft: null,
    })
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
})
