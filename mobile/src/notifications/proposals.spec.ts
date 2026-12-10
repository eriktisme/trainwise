import {
  type CoachSettings,
  DEFAULT_COACH_SETTINGS,
  type Proposal,
  type ThresholdProposal,
} from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { saveCommand, sendWaiting } from '@/outbox/outbox'
import { type PhoneDatabase, runUpdate } from '@/update/update'

import type { AppPlace, Notice, Permission } from './notice'
import { tellOfProposals } from './proposals'

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

const NOW = new Date('2026-12-09T08:00:00Z')

const plan = (id: string): Proposal => ({
  id,
  seasonPlanId: '0193a1b2-0000-7000-8000-000000000001',
  draftedAt: '2026-12-09T07:00:00Z',
  reasons: [],
  changes: [],
  exerciseLists: [],
  steps: [],
  targets: [],
})

const threshold = (id: string): ThresholdProposal => ({
  id,
  sport: 'cycling',
  measure: 'power',
  current: 248,
  proposed: 256,
  confidence: 'moderate',
  evidence: [],
  zones: [],
  workoutIds: [],
  provider: 'intervals.icu',
})

let pages = 0
const update = (
  db: PhoneDatabase,
  proposals: Proposal[],
  thresholdProposals: ThresholdProposal[] = [],
  coachSettings: CoachSettings | null = null
) =>
  runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: [], removed: [] },
        proposals,
        thresholdProposals,
        coachSettings,
        cursor: `cursor-${(pages += 1)}`,
        hasMore: false,
      },
    }),
  })

// A phone whose place and permission the spec sets, which records what it was asked to do.
const phone = (place: AppPlace, permission: Permission) => {
  const posted: Notice[] = []
  const dismissed: string[] = []
  const state = { place, permission, asked: 0 }
  const notifier = {
    place: () => state.place,
    permission: async () => state.permission,
    ask: () => {
      state.asked += 1
    },
    post: async (notice: Notice) => {
      posted.push(notice)
      return `notification-${notice.id}`
    },
    dismiss: async (notificationId: string) => {
      dismissed.push(notificationId)
    },
    remind: async () => {},
  }
  return { state, posted, dismissed, notifier }
}

const urls = (notices: readonly Notice[]) => notices.map(({ url }) => url)

// Declines the Proposal on the phone, then has TrainWise refuse it, which puts it back as waiting.
const declineRefused = async (db: PhoneDatabase, id: string) => {
  saveCommand(db, {
    id: '0193a1b2-0000-7000-8000-200000000001',
    name: 'declineProposal',
    payload: { id },
    createdAt: NOW,
  })
  return () =>
    sendWaiting({
      db,
      post: async (commands) => ({
        ok: true,
        data: {
          answers: commands.map((command) => ({
            id: command.id,
            status: 'refused' as const,
            reason: 'proposal moved on',
            message: 'No.',
          })),
        },
      }),
    })
}

describe('telling the Athlete of a Proposal', () => {
  it('notifies once for each Proposal that arrives while the app is closed, opening its own screen', async () => {
    const db = openDatabase()
    const { posted, notifier } = phone('background', 'granted')
    await update(db, [plan('p-1')], [threshold('t-1')])
    await tellOfProposals(db, notifier, NOW)
    await tellOfProposals(db, notifier, NOW)
    expect(urls(posted)).toEqual(['/proposal/p-1', '/threshold-proposal/t-1'])

    await update(db, [plan('p-1'), plan('p-2')], [threshold('t-1')])
    await tellOfProposals(db, notifier, NOW)
    expect(urls(posted).slice(2)).toEqual(['/proposal/p-2'])
  })

  it('asks for permission in front only once a Proposal waits, and never notifies of one the Athlete saw arrive', async () => {
    const db = openDatabase()
    const { state, posted, notifier } = phone('front', 'undetermined')
    await update(db, [])
    await tellOfProposals(db, notifier, NOW)
    expect(state.asked).toBe(0)

    await update(db, [plan('p-1')])
    await tellOfProposals(db, notifier, NOW)
    expect(state.asked).toBe(1)

    state.place = 'background'
    state.permission = 'granted'
    await tellOfProposals(db, notifier, NOW)
    expect(posted).toEqual([])
  })

  it('notifies of a Proposal that arrived before permission once it is given', async () => {
    const db = openDatabase()
    const { state, posted, notifier } = phone('background', 'undetermined')
    await update(db, [plan('p-1')])
    await tellOfProposals(db, notifier, NOW)
    expect(posted).toEqual([])

    state.permission = 'granted'
    await tellOfProposals(db, notifier, NOW)
    expect(urls(posted)).toEqual(['/proposal/p-1'])
  })

  it('never notifies again of an answer TrainWise refused, and takes a Notification away once its Proposal is gone', async () => {
    const db = openDatabase()
    const { posted, dismissed, notifier } = phone('background', 'granted')
    await update(db, [plan('p-1')])
    await tellOfProposals(db, notifier, NOW)
    const refuse = await declineRefused(db, 'p-1')
    await tellOfProposals(db, notifier, NOW)
    await refuse()
    await tellOfProposals(db, notifier, NOW)
    expect(urls(posted)).toEqual(['/proposal/p-1'])
    expect(dismissed).toEqual([])

    await update(db, [])
    await tellOfProposals(db, notifier, NOW)
    expect(dismissed).toEqual(['notification-p-1'])
  })

  it('never notifies while the Athlete turned Proposals off, nor of those once they turn it back on', async () => {
    const db = openDatabase()
    const { posted, notifier } = phone('background', 'granted')
    const off = { ...DEFAULT_COACH_SETTINGS, notifyProposals: false }
    await update(db, [plan('p-1')], [], off)
    await tellOfProposals(db, notifier, NOW)

    await update(db, [plan('p-1'), plan('p-2')], [], DEFAULT_COACH_SETTINGS)
    await tellOfProposals(db, notifier, NOW)

    expect(urls(posted)).toEqual(['/proposal/p-2'])
  })

  it('holds a Proposal that arrives in quiet hours until they end', async () => {
    const db = openDatabase()
    const { posted, notifier } = phone('background', 'granted')
    await update(db, [plan('p-1')], [], {
      ...DEFAULT_COACH_SETTINGS,
      quietFrom: '22:00',
      quietUntil: '07:00',
    })

    await tellOfProposals(db, notifier, new Date(2026, 11, 9, 23, 30))
    expect(posted).toEqual([])

    await tellOfProposals(db, notifier, new Date(2026, 11, 10, 7, 5))
    expect(urls(posted)).toEqual(['/proposal/p-1'])
  })
})
