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
  timeOffDrafts: [],
  painAnswers: {},
  timeOffAnswers: {},
  card: null,
  resumesOn: null,
  insightId: null,
  activityId: null,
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
const idsOf = (list: readonly { conversationId: string }[]) =>
  list.map(({ conversationId }) => conversationId)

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

    expect(
      list.earlier.map(({ title, messages }) => [title, messages])
    ).toEqual([
      ['How was my week?', 1],
      ['Can it move?', 2],
    ])
  })

  const three = [
    { conversationId: 'a', question: 'A?', askedAt: at('07T08:00') },
    { conversationId: 'b', question: 'B?', askedAt: at('08T08:00') },
    { conversationId: 'c', question: 'C?', askedAt: at('09T08:00') },
  ]

  it('puts pinned ones first, the last pinned on top, and an archived one only under Archived', () => {
    const { earlier, archived } = conversationsOf(three, [
      { id: 'a', pinnedAt: at('10T09:00'), archivedAt: null },
      { id: 'b', pinnedAt: at('10T08:00'), archivedAt: null },
      { id: 'c', pinnedAt: null, archivedAt: at('10T08:00') },
    ])

    expect(idsOf(earlier)).toEqual(['a', 'b'])
    expect(idsOf(archived)).toEqual(['c'])
  })

  it('brings an archived one back once it has a newer message', () => {
    const { earlier, archived } = conversationsOf(
      [
        ...three,
        { conversationId: 'a', question: 'Again?', askedAt: at('11T08:00') },
      ],
      [{ id: 'a', pinnedAt: null, archivedAt: at('10T08:00') }]
    )

    expect(idsOf(earlier)).toEqual(['a', 'c', 'b'])
    expect(archived).toEqual([])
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
