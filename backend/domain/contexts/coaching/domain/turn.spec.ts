import { describe, expect, it } from 'vitest'

import { turnForPhone } from './turn'

const turn = {
  id: '0193a1b2-0000-7000-8000-000000000001',
  conversationId: '0193a1b2-0000-7000-8000-000000000002',
  askedAt: new Date('2026-12-10T07:00:00Z'),
  question: 'Can Thursday’s run move?',
  answer: 'Friday works.',
  outcome: 'answered' as const,
  stoppedAt: null,
  insightId: null,
  activityId: null,
}
const drafted = '0193a1b2-0000-7000-8000-0000000000aa'
const pain = {
  id: '0193a1b2-0000-7000-8000-0000000000bb',
  area: 'knee',
  severity: 'moderate',
  changesMovement: false,
} as const

describe('a settled turn on the phone', () => {
  it('names each tool in the order it was called, each Proposal a tool drafted, and each Pain Report for the Athlete to confirm, once', () => {
    const phone = turnForPhone({
      ...turn,
      toolCalls: [
        { name: 'workout_options', result: JSON.stringify([{ kind: 'move' }]) },
        {
          name: 'propose_workout_option',
          result: JSON.stringify({ drafted: true, proposalId: drafted }),
        },
        {
          name: 'propose_workout_option',
          result: JSON.stringify({ drafted: false, reason: 'not offered' }),
        },
        { name: 'week', result: 'not JSON' },
        {
          name: 'report_pain',
          result: JSON.stringify({ drafted: true, draft: pain }),
        },
        {
          name: 'report_pain',
          result: 'This input was not accepted:\n✖ Invalid option',
        },
        // Drafted again in the turn, under the same ID.
        {
          name: 'report_pain',
          result: JSON.stringify({ drafted: true, draft: pain }),
        },
      ],
    })

    expect(phone.tools).toEqual([
      'workout_options',
      'propose_workout_option',
      'propose_workout_option',
      'week',
      'report_pain',
      'report_pain',
      'report_pain',
    ])
    expect(phone.proposalIds).toEqual([drafted])
    expect(phone.painDrafts).toEqual([pain])
  })
})
