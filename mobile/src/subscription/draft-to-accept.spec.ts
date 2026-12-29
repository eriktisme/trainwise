import type { Entitlement, SeasonPlanVersion } from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { phase } from '@/plan/fixtures'
import { runUpdate } from '@/update/update'

import {
  acceptOnAccess,
  keepOutcome,
  keepThenAsk,
  needsAccess,
  readDraftToAccept,
  readUnclearPurchase,
  stillWaits,
  takeDraftToAccept,
} from './draft-to-accept'
import { readEntitlement } from './entitlement'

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
const noAccess: Entitlement = {
  active: false,
  endsAt: null,
  kind: null,
  store: null,
  renews: false,
  hadTrial: false,
}

const phone = () => {
  const db = drizzle({ client: new Database(':memory:') })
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
    // An app just updated has not heard about access yet, and before launch everyone has it.
    expect(needsAccess(db, NOW)).toBe(false)
    await update({ entitlement: noAccess })
    expect(needsAccess(db, NOW)).toBe(true)
    await update({ entitlement: access })
    expect(needsAccess(db, NOW)).toBe(false)
    expect(needsAccess(db, new Date('2026-12-21T11:00:01Z'))).toBe(true)
  })

  it('needs none for a new version of a plan already accepted', async () => {
    const { db, update } = phone()
    const current = planOf(draft.id, '2026-12-07T09:00:00Z')
    await update({
      entitlement: noAccess,
      seasonPlans: { current, draft: newer },
    })
    expect(needsAccess(db, NOW)).toBe(false)
  })
})

describe('the plan an Athlete subscribed for', () => {
  it('is accepted once, and only when access arrives', async () => {
    const { db, update } = phone()
    await update({ seasonPlans: { current: null, draft } })
    acceptOnAccess(db, draft.id, NOW)
    expect(takeDraftToAccept(db, NOW)).toBeUndefined()
    await update({ entitlement: access })
    expect(takeDraftToAccept(db, NOW)).toBe(draft.id)
    expect(takeDraftToAccept(db, NOW)).toBeUndefined()
  })

  it('is not accepted when another Draft has replaced it', async () => {
    const { db, update } = phone()
    await update({ seasonPlans: { current: null, draft } })
    acceptOnAccess(db, draft.id, NOW)
    await update({
      entitlement: access,
      seasonPlans: { current: null, draft: newer },
    })
    expect(takeDraftToAccept(db, NOW)).toBeUndefined()
  })

  it('is the one tapped last, when an earlier one was kept', async () => {
    const { db, update } = phone()
    acceptOnAccess(db, draft.id, NOW)
    await update({
      entitlement: access,
      seasonPlans: { current: null, draft: newer },
    })
    expect(takeDraftToAccept(db, NOW, newer.id)).toBe(newer.id)
  })

  it('is accepted after an unclear purchase too, once access arrives', async () => {
    const { db, update } = phone()
    await update({
      entitlement: noAccess,
      seasonPlans: { current: null, draft },
    })
    keepOutcome(db, 'unclear', draft.id, NOW)
    await update({ entitlement: access })
    expect(takeDraftToAccept(db, NOW)).toBe(draft.id)
    expect(readUnclearPurchase(db)).toBeUndefined()
  })

  it('is still accepted when a restore finds the same purchase while access is on its way', async () => {
    const { db, update } = phone()
    await update({ seasonPlans: { current: null, draft } })
    keepOutcome(db, 'bought', draft.id, NOW)
    keepOutcome(db, 'bought', undefined, NOW)
    await update({ entitlement: access })
    expect(takeDraftToAccept(db, NOW)).toBe(draft.id)
  })

  it('no longer waits once a check finds no subscription', () => {
    const { db } = phone()
    keepOutcome(db, 'unclear', draft.id, NOW)
    expect(readUnclearPurchase(db)).toBeDefined()
    keepOutcome(db, 'nothing to restore', undefined, NOW)
    expect(readUnclearPurchase(db)).toBeUndefined()
  })

  it('is kept before TrainWise is asked, so closing the app then loses nothing', async () => {
    const { db } = phone()
    let kept: unknown
    await keepThenAsk(db, 'unclear', draft.id, async () => {
      kept = readUnclearPurchase(db)?.draftId
    })
    expect(kept).toBe(draft.id)
  })
})

const ended = (at: number) => ({
  entitlement: { ...noAccess, endsAt: new Date(at).toISOString() },
})

describe('a subscription bought without a plan to accept', () => {
  it('is not offered again until access arrives, or has come and ended', async () => {
    const { db, update } = phone()
    const waits = () => stillWaits(readDraftToAccept(db), readEntitlement(db))
    // Subscribing again: the earlier one ended before this purchase.
    await update(ended(NOW.getTime() - 1000))
    keepOutcome(db, 'bought', undefined, NOW)
    expect(waits()).toBe(true)
    await update(ended(NOW.getTime() + 1000))
    expect(waits()).toBe(false)
  })
})
