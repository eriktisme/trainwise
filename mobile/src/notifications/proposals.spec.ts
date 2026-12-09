import type { Proposal, ThresholdProposal } from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { type PhoneDatabase, runUpdate } from '@/update/update'

import {
  type AppPlace,
  type Permission,
  type ProposalNotice,
  tellOfProposals,
} from './proposals'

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
  thresholdProposals: ThresholdProposal[] = []
) =>
  runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: [], removed: [] },
        proposals,
        thresholdProposals,
        cursor: `cursor-${(pages += 1)}`,
        hasMore: false,
      },
    }),
  })

// A phone whose place and permission the spec sets, which records what it was asked to do.
const phone = (place: AppPlace, permission: Permission) => {
  const posted: ProposalNotice[] = []
  const state = { place, permission, asked: 0 }
  const notifier = {
    place: () => state.place,
    permission: async () => state.permission,
    ask: async () => {
      state.asked += 1
    },
    post: async (notice: ProposalNotice) => {
      posted.push(notice)
    },
  }
  return { state, posted, notifier }
}

describe('telling the Athlete of a Proposal', () => {
  it('notifies once for each Proposal that arrives while the app is closed, opening its own screen', async () => {
    const db = openDatabase()
    const { posted, notifier } = phone('background', 'granted')
    await update(db, [plan('p-1')], [threshold('t-1')])
    await tellOfProposals(db, notifier, NOW)
    await tellOfProposals(db, notifier, NOW)
    expect(posted.map(({ url }) => url)).toEqual([
      '/proposal/p-1',
      '/threshold-proposal/t-1',
    ])

    await update(db, [plan('p-1'), plan('p-2')], [threshold('t-1')])
    await tellOfProposals(db, notifier, NOW)
    expect(posted.map(({ url }) => url).slice(2)).toEqual(['/proposal/p-2'])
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

  it('neither posts nor asks with the app closed and no permission', async () => {
    const db = openDatabase()
    const { state, posted, notifier } = phone('background', 'denied')
    await update(db, [plan('p-1')])
    await tellOfProposals(db, notifier, NOW)
    expect(posted).toEqual([])
    expect(state.asked).toBe(0)
  })
})
