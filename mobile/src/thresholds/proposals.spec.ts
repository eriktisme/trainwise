import type { ThresholdProposal } from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { saveCommand, sendWaiting } from '@/outbox/outbox'
import { type PhoneDatabase, runUpdate } from '@/update/update'

import {
  readThresholdProposals,
  readThresholdReminders,
  rememberApproval,
} from './proposals'

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

const PROPOSAL = '0193a1b2-0000-7000-8000-000000000003'

const proposal: ThresholdProposal = {
  id: PROPOSAL,
  sport: 'cycling',
  measure: 'power',
  current: 248,
  proposed: 256,
  confidence: 'moderate',
  evidence: [
    { activityId: '0193a1b2-0000-7000-8000-000000000004', estimate: 257 },
  ],
  zones: [{ name: 'Endurance', before: 186, after: 192 }],
  workoutIds: [],
  provider: 'intervals.icu',
}

let pages = 0
const update = (db: PhoneDatabase, thresholdProposals: ThresholdProposal[]) =>
  runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: [], removed: [] },
        thresholdProposals,
        cursor: `cursor-${(pages += 1)}`,
        hasMore: false,
      },
    }),
  })

let made = 0
const answer = (
  db: PhoneDatabase,
  name: 'approveThresholdProposal' | 'declineThresholdProposal'
) => {
  made += 1
  const id = `0193a1b2-0000-7000-8000-2${String(made).padStart(11, '0')}`
  saveCommand(db, {
    id,
    name,
    payload: { id: PROPOSAL },
    createdAt: new Date(),
  })
  return id
}

const approveAndRemember = async (db: PhoneDatabase) => {
  await update(db, [proposal])
  const commandId = answer(db, 'approveThresholdProposal')
  rememberApproval(db, PROPOSAL, commandId, new Date(2026, 11, 9))
}

const proposedReminders = (db: PhoneDatabase) =>
  readThresholdReminders(db).map(({ proposed }) => proposed)

const answers = (db: PhoneDatabase) =>
  readThresholdProposals(db).map((row) => row.answer)

describe('a Threshold Proposal on the phone', () => {
  it('is answered at once with no signal, approved or declined', async () => {
    const approving = openDatabase()
    const declining = openDatabase()
    await update(approving, [proposal])
    await update(declining, [proposal])

    answer(approving, 'approveThresholdProposal')
    answer(declining, 'declineThresholdProposal')

    expect(answers(approving)).toEqual(['approved'])
    expect(answers(declining)).toEqual(['declined'])
  })

  it('stays remembered as approved after the Update that stops sending it', async () => {
    const db = openDatabase()
    await approveAndRemember(db)

    await update(db, [])

    expect(readThresholdProposals(db)).toEqual([])
    expect(proposedReminders(db)).toEqual([256])
  })

  it('leaves no reminder once TrainWise refuses the approval', async () => {
    const db = openDatabase()
    await approveAndRemember(db)

    await sendWaiting({
      db,
      post: async (commands) => ({
        ok: true,
        data: {
          answers: commands.map(({ id }) => ({
            id,
            status: 'refused',
            reason: 'threshold proposal not found',
            message: 'No.',
          })),
        },
      }),
    })

    expect(proposedReminders(db)).toEqual([])
  })
})
