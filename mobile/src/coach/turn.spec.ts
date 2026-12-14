import { describe, expect, it } from 'vitest'

import {
  conversationsOf,
  pausedUntil,
  shownTurn,
  stepsOf,
  toolsInBrief,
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
  painDrafts: [],
  painAnswers: {},
  resumesOn: null,
}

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

describe('a turn the app is not sending', () => {
  it('shows as dropped once the app no longer sends it, such as after it closed part-way, so it can be tried again', () => {
    expect(shownTurn(turn, new Set(['t1'])).outcome).toBeNull()
    expect(shownTurn(turn, new Set()).outcome).toBe('dropped')
    expect(shownTurn({ ...turn, outcome: 'answered' }, new Set()).outcome).toBe(
      'answered'
    )
  })
})
