import type { Proposal, SeasonPlanVersion } from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { saveCommand, sendWaiting } from '@/outbox/outbox'
import { type PhoneDatabase, runUpdate } from '@/update/update'

import { proposalView } from './proposal-view'
import { readProposals, readWaitingProposals } from './proposals'
import {
  draftCannotAccept,
  readAcceptedProposal,
  readHeldPlan,
  readSeasonPlans,
  readWaitingDraft,
} from './rows'

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

const CURRENT = '0193a1b2-0000-7000-8000-000000000001'
const PROPOSAL = '0193a1b2-0000-7000-8000-000000000003'
const DRAFT = '0193a1b2-0000-7000-8000-000000000002'
const OTHER = '0193a1b2-0000-7000-8000-000000000005'

const current: SeasonPlanVersion = {
  id: CURRENT,
  basedOnId: null,
  draftedAt: '2026-12-01T08:00:00Z',
  approvedAt: '2026-12-02T08:00:00Z',
  startsOn: '2026-12-01',
  phases: [],
}

const proposal = (seasonPlanId = CURRENT): Proposal => ({
  id: PROPOSAL,
  seasonPlanId,
  draftedAt: '2026-12-09T08:00:00Z',
  reasons: [],
  changes: [{ before: '0193a1b2-0000-7000-8000-000000000004', after: null }],
  exerciseLists: [],
  steps: [],
  targets: [],
})

const draft: SeasonPlanVersion = {
  id: DRAFT,
  basedOnId: CURRENT,
  draftedAt: '2026-12-08T08:00:00Z',
  approvedAt: null,
  startsOn: '2026-12-01',
  phases: [],
}

let pages = 0
const update = (
  db: PhoneDatabase,
  proposals: Proposal[],
  waiting: SeasonPlanVersion | null = null
) =>
  runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: [], removed: [] },
        seasonPlans: { current, draft: waiting },
        proposals,
        cursor: `cursor-${(pages += 1)}`,
        hasMore: false,
      },
    }),
  })

let made = 0
const answer = (
  db: PhoneDatabase,
  name: 'approveProposal' | 'declineProposal',
  proposalId = PROPOSAL
) => {
  made += 1
  const id = `0193a1b2-0000-7000-8000-2${String(made).padStart(11, '0')}`
  saveCommand(db, {
    id,
    name,
    payload: { id: proposalId },
    createdAt: new Date(),
  })
  return id
}

const waitingIds = (db: PhoneDatabase) =>
  readWaitingProposals(db).map(({ id }) => id)

describe('a Proposal on the phone', () => {
  it('arrives with an Update, and one TrainWise no longer sends goes', async () => {
    const db = openDatabase()

    await update(db, [proposal()])
    const arrived = waitingIds(db)
    await update(db, [])

    expect(arrived).toEqual([PROPOSAL])
    expect(waitingIds(db)).toEqual([])
  })

  it('is answered at once with no signal, approved or declined', async () => {
    const approving = openDatabase()
    const declining = openDatabase()
    await update(approving, [proposal()])
    await update(declining, [proposal()])

    answer(approving, 'approveProposal')
    answer(declining, 'declineProposal')

    expect(waitingIds(approving)).toEqual([])
    expect(waitingIds(declining)).toEqual([])
  })

  it('waits again when TrainWise refuses the approval', async () => {
    const db = openDatabase()
    await update(db, [proposal()])
    const approval = answer(db, 'approveProposal')

    await sendWaiting({
      db,
      post: async (commands) => ({
        ok: true,
        data: {
          answers: commands.map(({ id }) =>
            id === approval
              ? {
                  id,
                  status: 'refused',
                  reason: 'proposal moved on',
                  message: 'No.',
                }
              : { id, status: 'accepted' }
          ),
        },
      }),
    })

    expect(waitingIds(db)).toEqual([PROPOSAL])
  })

  it('drafted against an older plan stays unapproved, as TrainWise refuses it', async () => {
    const db = openDatabase()
    await update(db, [proposal('0193a1b2-0000-7000-8000-000000000009')])

    answer(db, 'approveProposal')

    expect(waitingIds(db)).toEqual([PROPOSAL])
  })

  it('waits for a Draft accepted offline to reach TrainWise, rather than saying it can no longer be accepted', async () => {
    const db = openDatabase()
    await update(db, [proposal()], draft)
    const cannotAccept = () =>
      proposalView(
        readProposals(db)[0]!,
        readSeasonPlans(db).current,
        { goalEvents: [], timeOff: [], today: '2026-12-09' },
        readHeldPlan(db)
      ).cannotAccept

    saveCommand(db, {
      id: '0193a1b2-0000-7000-8000-300000000001',
      name: 'approveSeasonPlan',
      payload: { id: DRAFT },
      createdAt: new Date(),
    })
    const offline = cannotAccept()
    await sendWaiting({
      db,
      post: async (commands) => ({
        ok: true,
        data: {
          answers: commands.map(({ id }) => ({ id, status: 'accepted' })),
        },
      }),
    })

    expect(offline).toBeDefined()
    expect(offline).not.toEqual(cannotAccept())
  })

  it('accepted offline keeps another one waiting, as TrainWise refuses one drafted before the Version it makes', async () => {
    const db = openDatabase()
    const other = { ...proposal(), id: OTHER }
    await update(db, [proposal(), other])
    answer(db, 'approveProposal')
    const view = () =>
      proposalView(
        readProposals(db).find(({ id }) => id === OTHER)!,
        readSeasonPlans(db).current,
        { goalEvents: [], timeOff: [], today: '2026-12-09' },
        readHeldPlan(db),
        readAcceptedProposal(db)
      ).cannotAccept
    const offline = view()

    answer(db, 'approveProposal', OTHER)
    const shown = waitingIds(db)
    await sendWaiting({
      db,
      post: async (commands) => ({
        ok: true,
        data: {
          answers: commands.map(({ id, payload }) =>
            (payload as { id: string }).id === OTHER
              ? {
                  id,
                  status: 'refused',
                  reason: 'proposal moved on',
                  message: 'No.',
                }
              : { id, status: 'accepted' }
          ),
        },
      }),
    })

    expect(shown).toEqual([OTHER])
    expect(offline).toBeDefined()
    expect(offline).not.toEqual(view())
  })

  it('accepted offline keeps a Draft accepted after it waiting, as TrainWise refuses a Draft made before the Version it makes', async () => {
    const db = openDatabase()
    await update(db, [proposal()], draft)
    answer(db, 'approveProposal')
    const before = draftCannotAccept(db)

    saveCommand(db, {
      id: '0193a1b2-0000-7000-8000-300000000002',
      name: 'approveSeasonPlan',
      payload: { id: DRAFT },
      createdAt: new Date(),
    })
    const { current: shown, draft: waiting } = readSeasonPlans(db)
    await sendWaiting({
      db,
      post: async (commands) => ({
        ok: true,
        data: {
          answers: commands.map(({ id, name }) =>
            name === 'approveSeasonPlan'
              ? {
                  id,
                  status: 'refused',
                  reason: 'season plan moved on',
                  message: 'No.',
                }
              : { id, status: 'accepted' }
          ),
        },
      }),
    })

    expect(shown?.id).toBe(CURRENT)
    expect(waiting?.id).toBe(DRAFT)
    expect(before).toBeDefined()
    expect(before).not.toEqual(draftCannotAccept(db))
  })

  it('accepted offline takes a waiting Draft out of what waits for the Athlete, as it can no longer be accepted', async () => {
    const db = openDatabase()
    await update(db, [proposal()], draft)
    expect(readWaitingDraft(db)?.id).toBe(DRAFT)

    answer(db, 'approveProposal')

    expect(readWaitingDraft(db)).toBeUndefined()
  })
})
