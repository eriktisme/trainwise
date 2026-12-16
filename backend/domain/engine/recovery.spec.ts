import { describe, expect, it } from 'vitest'

import { checkChange } from './check'
import { SCENARIOS } from './golden/scenarios'
import type { PlanInput } from './inputs'
import type { SeasonPlan, Workout } from './plan'
import { planSeason } from './plan-season'
import { recoverFromRace } from './recovery'

// The plan with each change made in place, as approving a Proposal makes it.
const changed = (
  plan: SeasonPlan,
  changes: readonly { before: Workout; after: Workout | null }[]
): SeasonPlan => ({
  ...plan,
  phases: plan.phases.map((phase) => ({
    ...phase,
    weeks: phase.weeks.map((week) => ({
      ...week,
      workouts: week.workouts.flatMap((workout) => {
        const change = changes.find(({ before }) => before === workout)
        return change === undefined ? [workout] : (change.after ?? [])
      }),
    })),
  })),
})

const recovered = (
  input: PlanInput | undefined,
  goalEventId: string,
  durationSeconds: number
) => {
  if (input === undefined) throw new Error('No such scenario.')
  const plan = planSeason(input)
  const goalEvent = input.goalEvents.find(({ id }) => id === goalEventId)
  if (goalEvent === undefined) throw new Error('No such Goal Event.')
  const race = { ...goalEvent, goalEventId, durationSeconds }
  const made = recoverFromRace(input, plan, race, goalEvent.date)
  return {
    plan,
    made,
    violations: checkChange(input, plan, changed(plan, made.changes)),
  }
}

describe('recovering from a race', () => {
  it('keeps the runs after a slow half marathon easy and short, within every rule', () => {
    // The novice's half marathon on 2027-04-18, run in 2:30: ten easy days, five without running and short.
    const { made, violations } = recovered(
      SCENARIOS.novice,
      '0193a5d0-0000-7000-8000-000000000003',
      9_000
    )

    expect(made.recovery).toMatchObject({
      until: '2027-04-28',
      shortUntil: '2027-04-23',
      noRunningUntil: '2027-04-23',
    })
    expect(
      made.changes.map(({ before, after }) => [
        before.date,
        before.kind === 'goal-event' ? null : before.minutes,
        after?.kind === 'easy' ? after.minutes : null,
      ])
    ).toEqual([
      ['2027-04-24', 55, 45],
      ['2027-04-25', 50, 45],
    ])
    expect(violations).toEqual([])
  })

  it('leaves a later Goal Event and its Taper as the Season Plan weighed them', () => {
    // The marathon on 2027-04-25 walked in 6:00, recovering until 2027-05-19, and the 200 km ride eleven days later, tapering from 2027-05-03.
    const { plan, made, violations } = recovered(
      SCENARIOS['two-a-events'],
      '0193a5d0-0000-7000-8000-000000000006',
      21_600
    )
    const taper = plan.phases.find(
      ({ kind, startsOn }) => kind === 'taper' && startsOn > '2027-04-25'
    )

    expect(made.changes.length).toBeGreaterThan(0)
    for (const { before } of made.changes) {
      expect(before.sport).toBe('running')
      expect(
        before.date < (taper?.startsOn ?? '') ||
          before.date > (taper?.endsOn ?? '')
      ).toBe(true)
    }
    expect(violations).toEqual([])
  })
})
