import { describe, expect, it } from 'vitest'

import { SCENARIOS } from './golden/scenarios'
import { planSeason } from './plan-season'
import { planScenario } from './scenario'

describe('a Scenario', () => {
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
