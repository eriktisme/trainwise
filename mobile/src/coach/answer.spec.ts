import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import type { PhoneDatabase } from '@/update/update'

import { ANSWERING_TRIES, answerTurn, type Stream } from './answer'
import { SAMPLE_WEEK_CARD } from './cards/samples'
import { endTurn, readConversation, storeCoachTurns } from './rows'

// The same migrations the app runs on the phone, against SQLite in Node.
const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

const PROPOSAL = '0193a1b2-0000-7000-8000-0000000000a1'
const asked = {
  id: '0193a1b2-0000-7000-8000-000000000001',
  conversationId: '0193a1b2-0000-7000-8000-0000000000c1',
  question: 'Can my long run move to Sunday?',
  askedAt: new Date('2026-12-10T07:00:00Z'),
}
const sse = (...events: object[]) =>
  events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')

/** Answers each request with the next of `answers`, run as it streams. */
const streaming =
  (...answers: ((onText: (text: string) => void) => void)[]): Stream =>
  async (_body, onText) => {
    answers.shift()?.(onText)
    return { ok: true }
  }

const stillAnswering = (onText: (text: string) => void) =>
  onText(sse({ type: 'working' }, { type: 'done', outcome: 'answering' }))

const answer = (db: PhoneDatabase, stream: Stream) =>
  answerTurn({ db, asked, stream, wait: async () => {}, isOpen: () => true })

describe('answering a message on the phone', () => {
  it('keeps the tools and each Proposal once when the API replays the answer to a message sent again', async () => {
    const db = openDatabase()
    await answer(
      db,
      streaming((onText) =>
        onText(
          sse(
            { type: 'tool', name: 'propose_workout_option' },
            { type: 'proposal', proposalId: PROPOSAL }
          )
        )
      )
    )
    await answer(
      db,
      streaming((onText) =>
        onText(
          sse(
            { type: 'text', text: 'Drafted.' },
            { type: 'proposal', proposalId: PROPOSAL },
            { type: 'done', outcome: 'answered' }
          )
        )
      )
    )

    expect(readConversation(db, asked.conversationId)).toMatchObject([
      {
        answer: 'Drafted.',
        outcome: 'answered',
        tools: ['propose_workout_option'],
        proposalIds: [PROPOSAL],
      },
    ])
  })

  it('keeps the card the Coach showed with its answer, so it opens offline as it was', async () => {
    const db = openDatabase()
    await answer(
      db,
      streaming((onText) =>
        onText(
          sse(
            { type: 'card', card: SAMPLE_WEEK_CARD },
            { type: 'text', text: 'Last week went differently.' },
            { type: 'done', outcome: 'answered' }
          )
        )
      )
    )

    expect(readConversation(db, asked.conversationId)).toMatchObject([
      { card: SAMPLE_WEEK_CARD },
    ])
  })

  it('never writes over a turn an Update settled while it streamed', async () => {
    const db = openDatabase()
    await answer(
      db,
      streaming((onText) => {
        storeCoachTurns(db, [
          {
            ...asked,
            askedAt: asked.askedAt.toISOString(),
            answer: 'Yes, Sunday works.',
            outcome: 'answered',
            stopped: false,
            tools: [],
            proposalIds: [],
            painDrafts: [],
            timeOffDrafts: [],
            card: null,
            insightId: null,
            activityId: null,
          },
        ])
        onText(sse({ type: 'text', text: 'Yes' }))
      })
    )

    expect(readConversation(db, asked.conversationId)).toMatchObject([
      { answer: 'Yes, Sunday works.', outcome: 'answered' },
    ])
  })

  it('keeps nothing that arrives once the Athlete stopped it, and says so after the next Update too', async () => {
    const db = openDatabase()
    let following = true

    await answerTurn({
      db,
      asked,
      stream: streaming((onText) => {
        onText(sse({ type: 'tool', name: 'week' }))
        following = false
        endTurn(db, asked.id, 'stopped')
        onText(
          sse(
            { type: 'text', text: 'Yes' },
            { type: 'done', outcome: 'answered' }
          )
        )
      }),
      wait: async () => {},
      isOpen: () => following,
    })
    const stopped = readConversation(db, asked.conversationId)
    storeCoachTurns(db, [
      {
        ...asked,
        askedAt: asked.askedAt.toISOString(),
        answer: '',
        outcome: 'failed',
        stopped: true,
        tools: ['week'],
        proposalIds: [],
        painDrafts: [],
        timeOffDrafts: [],
        card: null,
        insightId: null,
        activityId: null,
      },
    ])

    expect(stopped).toMatchObject([{ answer: '', outcome: 'stopped' }])
    expect(readConversation(db, asked.conversationId)).toMatchObject([
      { answer: '', outcome: 'stopped' },
    ])
  })

  it('says the Coach is still answering, not that the connection dropped, once it stops waiting for an earlier request', async () => {
    const db = openDatabase()

    await answer(
      db,
      streaming(
        ...Array.from({ length: ANSWERING_TRIES }, () => stillAnswering)
      )
    )

    expect(readConversation(db, asked.conversationId)).toMatchObject([
      { outcome: 'still answering' },
    ])
  })

  it.each([
    { status: 403, reason: 'rejected', outcome: 'coach off' },
    { status: 402, reason: 'rejected', outcome: 'subscription ended' },
    { status: 500, reason: 'failed', outcome: 'failed' },
    { status: undefined, reason: 'offline', outcome: 'dropped' },
  ] as const)(
    'says why TrainWise answered $status rather than that the connection dropped',
    async ({ status, reason, outcome }) => {
      const db = openDatabase()

      await answer(db, async () => ({ ok: false, reason, status }))

      expect(readConversation(db, asked.conversationId)).toMatchObject([
        { outcome },
      ])
    }
  )
})
