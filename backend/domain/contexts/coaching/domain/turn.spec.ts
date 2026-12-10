import { describe, expect, it } from 'vitest'

import { turnForPhone } from './turn'

const turn = {
  id: '0193a1b2-0000-7000-8000-000000000001',
  conversationId: '0193a1b2-0000-7000-8000-000000000002',
  askedAt: new Date('2026-12-10T07:00:00Z'),
  question: 'Can Thursday’s run move?',
  answer: 'Friday works.',
  outcome: 'answered' as const,
}
const drafted = '0193a1b2-0000-7000-8000-0000000000aa'

describe('a settled turn on the phone', () => {
  it('names each tool in the order it was called, and each Proposal a tool drafted', () => {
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
      ],
    })

    expect(phone.tools).toEqual([
      'workout_options',
      'propose_workout_option',
      'propose_workout_option',
      'week',
    ])
    expect(phone.proposalIds).toEqual([drafted])
  })
})
