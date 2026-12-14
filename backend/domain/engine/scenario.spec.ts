import { describe, expect, it } from 'vitest'

import { SCENARIOS } from './golden/scenarios'
import { whatIfsFor } from './golden/what-ifs'
import { planSeason } from './plan-season'
import { planScenario } from './scenario'

const explorations = Object.entries(SCENARIOS).flatMap(([key, input]) =>
  whatIfsFor(input).map((change) => [key, change.kind, input, change] as const)
)

describe('a Scenario', () => {
  it.each(explorations)(
    'plans %s under %s on a copy, leaving the inputs as they were',
    (_, __, input, change) => {
      const before = structuredClone(input)
      const plan = planSeason(input)

      const explored = planScenario(input, change, plan, input.startsOn)

      expect(explored).toHaveProperty('plan')
      expect('plan' in explored && explored.plan).not.toEqual(plan)
      expect(input).toEqual(before)
    }
  )

  it('will not make a Goal Event inside time off count for more, since no Priority trains through an Interruption', () => {
    const input = SCENARIOS['two-event']
    if (input === undefined) throw new Error('No two-event season.')
    const event = input.goalEvents[0]
    if (event === undefined) throw new Error('No Goal Event.')
    const ill = {
      id: 'ill',
      type: 'illness' as const,
      startsOn: event.date,
      endsOn: event.date,
      restriction: null,
    }
    const withIllness = {
      ...input,
      goalEvents: input.goalEvents.map((each) =>
        each.id === event.id ? { ...each, priority: 'B' as const } : each
      ),
      interruptions: [...input.interruptions, ill],
    }

    const explored = planScenario(
      withIllness,
      { kind: 'goal-event-priority', goalEventId: event.id, priority: 'A' },
      planSeason(withIllness),
      withIllness.startsOn
    )

    expect(explored).toEqual({
      refused: {
        code: 'goal-event-during-interruption',
        params: { goalEvent: event.id, interruption: 'ill' },
      },
    })
  })
})
