import type { Entitlement, SeasonPlanVersion } from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { phase } from '@/plan/fixtures'
import { type PhoneDatabase, runUpdate } from '@/update/update'

import {
  acceptOnAccess,
  needsAccess,
  takeDraftToAccept,
} from './draft-to-accept'

const NOW = new Date('2026-12-07T10:00:00Z')

const planOf = (id: string, approvedAt: string | null): SeasonPlanVersion => ({
  id,
  basedOnId: null,
  draftedAt: '2026-12-07T08:00:00Z',
  approvedAt,
  startsOn: '2026-12-07',
  phases: [phase('base', '2026-12-07', 4)],
})
const draft = planOf('0193a1b2-0000-7000-8000-000000000001', null)
const newer = planOf('0193a1b2-0000-7000-8000-000000000002', null)

const access: Entitlement = {
  active: true,
  endsAt: '2026-12-21T10:00:00Z',
  kind: 'trial',
  store: 'app store',
  renews: true,
  hadTrial: true,
}

const phone = () => {
  const db: PhoneDatabase = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  let pages = 0
  const update = (page: {
    entitlement?: Entitlement
    seasonPlans?: {
      current: SeasonPlanVersion | null
      draft: SeasonPlanVersion | null
    }
  }) =>
    runUpdate({
      db,
      fetchPage: async () => ({
        ok: true,
        data: {
          activities: { changed: [], removed: [] },
          ...page,
          cursor: `cursor-${(pages += 1)}`,
          hasMore: false,
        },
      }),
    })
  return { db, update }
}

describe('accepting a Season Plan', () => {
  it('needs access for the first one, until TrainWise says there is, and again once it ends', async () => {
    const { db, update } = phone()
    await update({ seasonPlans: { current: null, draft } })
    expect(needsAccess(db, NOW)).toBe(true)
    await update({ entitlement: access })
    expect(needsAccess(db, NOW)).toBe(false)
    expect(needsAccess(db, new Date('2026-12-21T10:00:01Z'))).toBe(true)
  })

  it('needs none for a new version of a plan already accepted', async () => {
    const { db, update } = phone()
    const current = planOf(draft.id, '2026-12-07T09:00:00Z')
    await update({ seasonPlans: { current, draft: newer } })
    expect(needsAccess(db, NOW)).toBe(false)
  })
})

describe('the plan an Athlete subscribed for', () => {
  it('is accepted once, and only when access arrives', async () => {
    const { db, update } = phone()
    await update({ seasonPlans: { current: null, draft } })
    acceptOnAccess(db, draft.id)
    expect(takeDraftToAccept(db, NOW)).toBeUndefined()
    await update({ entitlement: access })
    expect(takeDraftToAccept(db, NOW)).toBe(draft.id)
    expect(takeDraftToAccept(db, NOW)).toBeUndefined()
  })

  it('is not accepted when another Draft has replaced it', async () => {
    const { db, update } = phone()
    await update({ seasonPlans: { current: null, draft } })
    acceptOnAccess(db, draft.id)
    await update({
      entitlement: access,
      seasonPlans: { current: null, draft: newer },
    })
    expect(takeDraftToAccept(db, NOW)).toBeUndefined()
  })
})
