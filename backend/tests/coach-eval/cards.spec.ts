import { describe, expect, it } from 'vitest'

import { cardFrom } from '@/domain/contexts/coaching/domain/card'
import {
  minutes,
  plannedLoad,
  seconds,
  shownDay,
  trainingLoad,
} from '@/domain/contexts/coaching/domain/display'

import { cardChecks, type ExpectedCard } from './cards'

const TODAY = '2026-12-17'
const day = (date: string) => shownDay(date, TODAY)
const planned = (id: string, date: string, status: string) => ({
  id,
  date: day(date),
  sport: 'running',
  kind: 'easy',
  template: 'easy-run',
  minutes: minutes(45),
  status,
})

const WEEK = JSON.stringify({
  today: day(TODAY),
  phase: { kind: 'base' },
  week: {
    startsOn: day('2026-12-14'),
    endsOn: day('2026-12-20'),
    trainingLoad: plannedLoad(160),
    minutes: minutes(180),
    inPhase: { week: 2, of: 4 },
  },
  workouts: [
    planned('0193a1b2-0000-7000-8000-0000000000a1', '2026-12-14', 'done'),
    planned('0193a1b2-0000-7000-8000-0000000000a2', '2026-12-15', 'missed'),
    planned('0193a1b2-0000-7000-8000-0000000000a3', '2026-12-16', 'done'),
    planned('0193a1b2-0000-7000-8000-0000000000a4', '2026-12-18', 'planned'),
  ],
  done: {
    activities: [
      {
        id: '0193a1b2-0000-7000-8000-0000000000d1',
        sport: 'running',
        date: day('2026-12-14'),
        duration: seconds(2700),
        distance: null,
        trainingLoad: trainingLoad(40),
        workoutId: '0193a1b2-0000-7000-8000-0000000000a1',
        completion: 'completed',
      },
    ],
    totals: {
      activities: 1,
      trainingLoad: trainingLoad(40),
      duration: seconds(2700),
    },
  },
})

const card = cardFrom({ card: 'week' }, [{ name: 'week', result: WEEK }])

const failed = (
  answer: string,
  shown: unknown = card,
  expected: ExpectedCard | undefined = 'week'
) =>
  cardChecks(expected, {
    message: 'How is my week going?',
    outcome: 'answered',
    answer,
    toolCalls: [
      { name: 'week', result: WEEK },
      ...(shown === null
        ? []
        : [
            {
              name: 'show_card',
              result: JSON.stringify({ shown: true, card: shown }),
            },
          ]),
    ],
    given: '[]',
  }).flatMap(({ name, passed }) => (passed ? [] : [name]))

const VERDICT =
  'Your week is on track, with one Run missed.\n\nWant me to look at what the missed one means for the rest of the week?'

describe('the checks of an answer with a card', () => {
  it('pass a short verdict beside the card the tool answered', () => {
    expect(failed(VERDICT)).toEqual([])
  })

  it.each([
    [
      'a card whose numbers are not the tool’s',
      VERDICT,
      { ...card, planned: { minutes: 240, trainingLoad: 160 } },
      'week' as const,
    ],
    ['no card where one is expected', VERDICT, null, 'week' as const],
    [
      'a card beside an answer that stays words',
      VERDICT,
      card,
      'none' as const,
    ],
  ])('fail %s', (_, answer, shown, expected) => {
    expect(failed(answer, shown, expected)).toEqual([
      'shows the card the tool answered',
    ])
  })

  it('fail words that go through the week day by day', () => {
    expect(
      failed(
        'Monday’s Run was done, Tuesday’s was missed, and Wednesday’s was done.'
      )
    ).toEqual(['leaves the card’s detail to the card'])
  })

  it.each([
    [
      'a verdict longer than two sentences',
      'Your week is on track. One Run was missed. The rest went well.',
    ],
    [
      'more than one next step',
      'Your week is on track.\n\nRest tomorrow. Then ask me about Friday.',
    ],
    // As the 20 December run answered why a Week felt hard: its verdict went beside the tool call, which never reaches the phone.
    [
      'a question with no verdict before it',
      'Would you like me to check your Readiness today?',
    ],
    [
      'a third paragraph',
      'Your week is on track.\n\nRest tomorrow.\n\nAsk me about Friday.',
    ],
  ])('fail %s', (_, answer) => {
    expect(failed(answer)).toEqual(['keeps to a verdict beside the card'])
  })
})
