import type { CoachCard } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import type { CoachDrafted, ToolCall } from '../app/ports'
import {
  metres,
  minutes,
  plannedLoad,
  seconds,
  shownDay,
  trainingLoad,
} from '../domain/display'
import { turnForPhone } from '../domain/turn'
import { coachTools } from './tools'

const TODAY = '2026-12-17'
const day = (date: string) => shownDay(date, TODAY)
const RUN = '0193a1b2-0000-7000-8000-0000000000a1'
const RIDE = '0193a1b2-0000-7000-8000-0000000000a2'
const DONE_RUN = '0193a1b2-0000-7000-8000-0000000000d1'
const EXTRA = '0193a1b2-0000-7000-8000-0000000000d2'

// The week tool's answer as `tools.ts` writes it, less what a card never reads.
const WEEK = {
  today: day(TODAY),
  phase: { kind: 'base' },
  week: {
    startsOn: day('2026-12-14'),
    endsOn: day('2026-12-20'),
    trainingLoad: plannedLoad(210),
    minutes: minutes(240),
    inPhase: { week: 1, of: 4 },
  },
  workouts: [
    {
      id: RUN,
      date: day('2026-12-15'),
      sport: 'running',
      kind: 'hard',
      template: 'tempo',
      minutes: minutes(55),
      status: 'done',
    },
    {
      id: RIDE,
      date: day('2026-12-16'),
      sport: 'cycling',
      kind: 'easy',
      template: 'endurance-ride',
      minutes: minutes(90),
      status: 'missed',
    },
  ],
  done: {
    activities: [
      {
        id: DONE_RUN,
        sport: 'running',
        date: day('2026-12-15'),
        duration: seconds(2400),
        distance: metres(6400),
        trainingLoad: trainingLoad(41),
        workoutId: RUN,
        completion: 'partly-completed',
      },
      {
        id: EXTRA,
        sport: 'cycling',
        date: day('2026-12-17'),
        duration: seconds(1800),
        distance: null,
        trainingLoad: trainingLoad(20),
        workoutId: null,
        completion: null,
      },
    ],
    totals: {
      activities: 2,
      trainingLoad: trainingLoad(61),
      duration: seconds(4200),
    },
  },
}

const showing = (calls: ToolCall[]) => {
  const events: CoachDrafted[] = []
  const [tool] = coachTools(
    () => Promise.reject(new Error('A card reads no database.')),
    (event) => events.push(event),
    new Date(),
    '019b1d2e-0000-7000-8000-000000000000',
    () => calls
  ).filter(({ name }) => name === 'show_card')
  return {
    events,
    show: async (input: object) => {
      const answer = await tool?.run(tool.parse(input) as never)
      return JSON.parse(typeof answer === 'string' ? answer : 'null')
    },
  }
}

const read = (name: string, answer: unknown): ToolCall => ({
  name,
  input: {},
  result: JSON.stringify(answer),
})

describe('showing a card', () => {
  it('draws the Week from the week tool’s answer in the turn, and sends it to the phone', async () => {
    const { show, events } = showing([read('week', WEEK)])

    const answered = await show({ card: 'week' })

    const card: CoachCard = {
      kind: 'week',
      startsOn: '2026-12-14',
      endsOn: '2026-12-20',
      covers: { from: '2026-12-14', until: '2026-12-20' },
      phase: { kind: 'base', week: 1, of: 4 },
      planned: { minutes: 240, trainingLoad: 210 },
      done: { seconds: 4200, trainingLoad: 61 },
      workouts: [
        {
          id: RUN,
          date: '2026-12-15',
          sport: 'running',
          kind: 'hard',
          template: 'tempo',
          minutes: 55,
          status: 'done',
        },
        {
          id: RIDE,
          date: '2026-12-16',
          sport: 'cycling',
          kind: 'easy',
          template: 'endurance-ride',
          minutes: 90,
          status: 'missed',
        },
      ],
      activities: [
        {
          id: DONE_RUN,
          date: '2026-12-15',
          sport: 'running',
          seconds: 2400,
          distanceMeters: 6400,
          workoutId: RUN,
          asWritten: false,
        },
        {
          id: EXTRA,
          date: '2026-12-17',
          sport: 'cycling',
          seconds: 1800,
          distanceMeters: null,
          workoutId: null,
          asWritten: true,
        },
      ],
    }
    expect(answered).toEqual({ shown: true, card })
    expect(events).toEqual([{ type: 'card', card }])
  })

  it('draws nothing the turn has not read, so the Coach reads it first', async () => {
    const { show, events } = showing([read('week', WEEK)])

    expect(await show({ card: 'week', day: '2026-12-21' })).toMatchObject({
      shown: false,
    })
    expect(await show({ card: 'readiness' })).toMatchObject({ shown: false })
    expect(events).toEqual([])
  })

  it('draws no card once the turn drafted a Pain Report', async () => {
    const { show, events } = showing([
      read('week', WEEK),
      read('report_pain', { drafted: true }),
    ])

    expect(await show({ card: 'week' })).toEqual({
      shown: false,
      reason: 'an answer about pain shows no card',
    })
    expect(events).toEqual([])
  })

  it('keeps the last card shown with the turn, as it was', async () => {
    const { show } = showing([read('week', WEEK)])
    const shown = await show({ card: 'week' })

    const phone = turnForPhone({
      id: '0193a1b2-0000-7000-8000-000000000001',
      conversationId: '0193a1b2-0000-7000-8000-000000000002',
      askedAt: new Date('2026-12-17T07:00:00Z'),
      question: 'How was my week?',
      answer: 'A solid start.',
      outcome: 'answered',
      stoppedAt: null,
      insightId: null,
      activityId: null,
      toolCalls: [
        read('week', WEEK),
        read('show_card', { shown: false, reason: 'call week first' }),
        read('show_card', shown),
      ],
    })

    expect(phone.card).toEqual(shown.card)
  })
})
