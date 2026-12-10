import { describe, expect, it } from 'vitest'

import {
  conversationsOf,
  pausedUntil,
  stepsOf,
  toolsInBrief,
  turnAfter,
  type TurnRow,
} from './turn'

const turn: TurnRow = {
  id: 't1',
  conversationId: 'c1',
  askedAt: new Date('2026-12-10T07:00:00Z'),
  question: 'Why is there a hard run today?',
  answer: '',
  outcome: null,
  tools: [],
  proposalIds: [],
  resumesOn: null,
}

describe('a turn as it streams in', () => {
  it('grows its answer and tools, keeps each Proposal once, and ends only on a real outcome', () => {
    const streamed = [
      { type: 'working' },
      { type: 'tool', name: 'week' },
      { type: 'text', text: 'Today is ' },
      { type: 'proposal', proposalId: 'p1' },
      { type: 'proposal', proposalId: 'p1' },
      { type: 'text', text: 'your hard run.' },
      { type: 'done', outcome: 'answering' },
    ] as const
    const answering = streamed.reduce(turnAfter, turn)

    expect(answering).toMatchObject({
      answer: 'Today is your hard run.',
      tools: ['week'],
      proposalIds: ['p1'],
      outcome: null,
    })
    expect(
      turnAfter(answering, {
        type: 'done',
        outcome: 'over cap',
        resumesOn: '2027-01-01',
      })
    ).toMatchObject({ outcome: 'over cap', resumesOn: '2027-01-01' })
  })
})

describe('what the Coach did', () => {
  it('names each tool once in a row, the last still going, and leaves out one this build does not know', () => {
    const tools = ['week', 'week', 'a-later-tool', 'workout']

    expect(stepsOf(tools)).toEqual([
      { words: 'Read your week', current: false },
      { words: 'Reading the workout', current: true },
    ])
    expect(toolsInBrief(tools)).toBe('Read your week · Read the workout')
    expect(toolsInBrief(['a-later-tool'])).toBeUndefined()
  })
})

describe('the Spend Cap on the phone', () => {
  const overCap = {
    outcome: 'over cap' as const,
    askedAt: new Date('2026-12-30T10:00:00Z'),
    resumesOn: null,
  }

  it('pauses the Coach until the first of next month, and not after', () => {
    expect(pausedUntil(overCap, '2026-12-31')).toBe('2027-01-01')
    expect(pausedUntil(overCap, '2027-01-01')).toBeUndefined()
    expect(
      pausedUntil({ ...overCap, outcome: 'answered' }, '2026-12-30')
    ).toBeUndefined()
  })
})

const at = (iso: string) => new Date(`2026-12-${iso}:00Z`)

describe('the list of Conversations', () => {
  it('names each by its first message, newest first', () => {
    const list = conversationsOf([
      {
        conversationId: 'b',
        question: 'How was my week?',
        askedAt: at('09T08:00'),
      },
      {
        conversationId: 'a',
        question: 'Can it move?',
        askedAt: at('07T08:00'),
      },
      { conversationId: 'a', question: 'And Friday?', askedAt: at('07T08:05') },
    ])

    expect(list.map(({ title, messages }) => [title, messages])).toEqual([
      ['How was my week?', 1],
      ['Can it move?', 2],
    ])
  })
})
