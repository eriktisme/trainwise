import {
  heldSeasonPlans,
  type SeasonPlans,
  type SeasonPlanVersion,
} from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { saveCommand, sendWaiting } from '@/outbox/outbox'
import { type PhoneDatabase, runUpdate } from '@/update/update'

import {
  heldSeasonPlansOf,
  isDrafting,
  readSeasonPlans,
  readSentApprovals,
} from './rows'

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

const CURRENT = '0193a1b2-0000-7000-8000-000000000001'
const DRAFT = '0193a1b2-0000-7000-8000-000000000002'

const version = (
  id: string,
  basedOnId: string | null,
  approvedAt: string | null
): SeasonPlanVersion => ({
  id,
  basedOnId,
  draftedAt: id === CURRENT ? '2026-12-01T08:00:00Z' : '2026-12-05T08:00:00Z',
  approvedAt,
  startsOn: '2026-12-01',
  phases: [],
})

let pages = 0
const update = (db: PhoneDatabase, seasonPlans: SeasonPlans) =>
  runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: [], removed: [] },
        seasonPlans,
        cursor: `cursor-${(pages += 1)}`,
        hasMore: false,
      },
    }),
  })

let made = 0
const save = (
  db: PhoneDatabase,
  name: 'approveSeasonPlan' | 'draftSeasonPlan',
  payload: { id: string; startsOn?: string }
): string => {
  made += 1
  const id = `0193a1b2-0000-7000-8000-1${String(made).padStart(11, '0')}`
  saveCommand(db, {
    id,
    name,
    payload,
    createdAt: new Date(),
  })
  return id
}

const shownIds = (db: PhoneDatabase) => {
  const { current, draft } = readSeasonPlans(db)
  return { current: current?.id, draft: draft?.id }
}

describe('approving a Draft on the phone', () => {
  const waitingDraft = {
    current: version(CURRENT, null, '2026-12-02T08:00:00Z'),
    draft: version(DRAFT, CURRENT, null),
  }

  it('makes it the current Season Plan at once, with no signal', async () => {
    const db = openDatabase()
    await update(db, waitingDraft)

    save(db, 'approveSeasonPlan', { id: DRAFT })

    expect(shownIds(db)).toEqual({ current: DRAFT, draft: undefined })
    expect(readSeasonPlans(db).current?.approvedAt).toBeNull()
  })

  it('puts the plan back as it was when TrainWise refuses the approval', async () => {
    const db = openDatabase()
    await update(db, waitingDraft)
    const approval = save(db, 'approveSeasonPlan', { id: DRAFT })

    await sendWaiting({
      db,
      post: async (commands) => ({
        ok: true,
        data: {
          answers: commands.map(({ id }) =>
            id === approval
              ? { id, status: 'refused', reason: 'newer draft', message: 'No.' }
              : { id, status: 'accepted' }
          ),
        },
      }),
    })

    expect(shownIds(db)).toEqual({ current: CURRENT, draft: DRAFT })
  })

  it('leaves a Draft made from an older plan as a Draft, as TrainWise refuses it', async () => {
    const db = openDatabase()
    await update(db, {
      current: version(CURRENT, null, '2026-12-02T08:00:00Z'),
      draft: version(DRAFT, '0193a1b2-0000-7000-8000-000000000009', null),
    })

    save(db, 'approveSeasonPlan', { id: DRAFT })

    expect(shownIds(db)).toEqual({ current: CURRENT, draft: DRAFT })
  })
})

describe('an approval on its way', () => {
  it('counts as sent once TrainWise accepts it, before the Update brings when it was approved', async () => {
    const db = openDatabase()
    await update(db, {
      current: version(CURRENT, null, '2026-12-02T08:00:00Z'),
      draft: version(DRAFT, CURRENT, null),
    })
    save(db, 'approveSeasonPlan', { id: DRAFT })
    const before = readSentApprovals(db)

    await sendWaiting({
      db,
      post: async (commands) => ({
        ok: true,
        data: {
          answers: commands.map(({ id }) => ({ id, status: 'accepted' })),
        },
      }),
    })

    expect(before).toEqual([])
    expect(readSentApprovals(db)).toEqual([DRAFT])
  })
})

describe('the Season Plans the phone holds', () => {
  it('names the current Version and the Draft TrainWise sent, not one approved only on the phone', async () => {
    const db = openDatabase()
    await update(db, {
      current: version(CURRENT, null, '2026-12-02T08:00:00Z'),
      draft: version(DRAFT, CURRENT, null),
    })

    save(db, 'approveSeasonPlan', { id: DRAFT })

    expect(heldSeasonPlansOf(db)).toBe(heldSeasonPlans(CURRENT, DRAFT))
  })
})

describe('asking for a Draft', () => {
  it('counts as drafting until that Draft arrives in an Update', async () => {
    const db = openDatabase()
    await update(db, { current: null, draft: null })

    save(db, 'draftSeasonPlan', { id: DRAFT, startsOn: '2026-12-05' })
    const waiting = isDrafting(db)
    await update(db, { current: null, draft: version(DRAFT, null, null) })

    expect(waiting).toBe(true)
    expect(isDrafting(db)).toBe(false)
  })
})
