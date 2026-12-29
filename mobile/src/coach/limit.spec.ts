import type { AccessEnded } from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { consents, updateState } from '@/db/schema'

import { overCapWords, readStatusInputs, statusOf } from './limit'
import { readConversation, startTurn, writeTurn } from './rows'

/** A phone holding a message the limit stopped on each of `days`, and when the limit was raised. */
const phone = ({
  days,
  raised = null,
  on = true,
  failure = null,
}: {
  readonly days: readonly string[]
  readonly raised?: string | null
  readonly on?: boolean
  readonly failure?: 'offline' | 'unreachable' | null
}) => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  db.insert(updateState)
    .values({
      id: 1,
      failure,
      coachLimitRaisedAt: raised === null ? null : new Date(raised),
    })
    .run()
  db.insert(consents).values({ id: 1, coachAgreed: on, coachWording: 1 }).run()
  for (const day of days)
    writeTurn(db, {
      ...startTurn(db, {
        id: day,
        conversationId: 'c1',
        question: 'How was my week?',
        askedAt: new Date(`${day}T10:00:00Z`),
      }),
      outcome: 'over cap',
    })
  return (today: string, ended?: AccessEnded) => {
    const status = statusOf(readStatusInputs(db), today, ended)
    return {
      kind: status.kind,
      words: readConversation(db, 'c1').map((turn) =>
        overCapWords(turn, status)
      ),
      own: overCapWords(
        { ...readConversation(db, 'c1')[0]!, insightId: 'i1' },
        status
      ),
    }
  }
}

const HAS = 'The Coach has reached this month’s limit'
const HAD = 'The Coach had reached its limit for the month'
const ASK = 'That has passed, so you can ask this again.'

describe('the month’s limit on the phone', () => {
  it('pauses the Coach until the first of next month, and not after', () => {
    const on = phone({ days: ['2026-12-20'] })

    expect(on('2026-12-31')).toMatchObject({
      kind: 'paused',
      words: [
        {
          title: HAS,
          next: expect.stringContaining('again on Friday 1 January.'),
        },
      ],
    })
    expect(on('2027-01-01')).toMatchObject({
      kind: 'ready',
      words: [{ title: HAD, next: ASK }],
    })
  })

  it('lets the Athlete ask again once it is raised, until it is reached again, when every message says so', () => {
    const raised = '2026-12-21T09:00:00Z'

    expect(phone({ days: ['2026-12-20'], raised })('2026-12-21')).toMatchObject(
      { kind: 'ready', words: [{ title: HAD, next: ASK }] }
    )
    const again = phone({ days: ['2026-12-20', '2026-12-22'], raised })(
      '2026-12-22'
    )
    expect(again.kind).toBe('paused')
    expect(again.words.map(({ title }) => title)).toEqual([HAS, HAS])
  })

  it('gives an older month’s message the day the Coach answers again while a later month’s limit is reached', () => {
    const { words } = phone({ days: ['2026-12-20', '2027-01-25'] })(
      '2027-01-26'
    )

    expect(words[0]).toEqual({
      title: HAD,
      next: 'It answers again on Monday 1 February.',
    })
  })

  it('never says to ask again while TrainWise cannot be reached, with the Coach off, once access ended, or under a turn the Athlete never asked for', () => {
    const days = ['2026-12-20']
    const { words: offline } = phone({ days, failure: 'offline' })('2027-01-02')
    const { words: unreachable } = phone({ days, failure: 'unreachable' })(
      '2027-01-02'
    )
    const { words: off } = phone({ days, on: false })('2027-01-02')

    const { words: ended } = phone({ days })('2027-01-02', 'free time ended')

    for (const words of [offline, unreachable, off, ended])
      expect(words).toEqual([{ title: HAD }])
    expect(phone({ days })('2027-01-02').own.next).toBeUndefined()
  })
})
