import {
  heldSeasonPlans,
  type SeasonPlans,
  type SeasonPlanVersion,
} from '@repo/contracts'
import { cpSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import Database from 'better-sqlite3'
import { type BetterSQLite3Database, drizzle } from 'drizzle-orm/better-sqlite3'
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

const MIGRATIONS = new URL('../db/migrations', import.meta.url).pathname

const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, { migrationsFolder: MIGRATIONS })
  return db
}

// The phone as the app before `upTo` left it, which the full set then upgrades.
const migratedUpTo = (db: BetterSQLite3Database, upTo: string): void => {
  const folder = mkdtempSync(join(tmpdir(), 'migrations-'))
  for (const name of readdirSync(MIGRATIONS))
    if (name < upTo)
      cpSync(join(MIGRATIONS, name), join(folder, name), { recursive: true })
  migrate(db, { migrationsFolder: folder })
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

describe('a phone upgraded to the app that shows exercises', () => {
  it('forgets the Versions it held without their exercises, so the next Update brings them again', async () => {
    const client = new Database(':memory:')
    const db = drizzle({ client })
    migratedUpTo(db, '20261208155537_exercise-lists')
    const held = {
      current: version(CURRENT, null, '2026-12-02T08:00:00Z'),
      draft: version(DRAFT, CURRENT, null),
    }
    // As the older app stored them, with no column for the exercises it never read.
    for (const table of [
      'confirmed_season_plan_versions',
      'season_plan_versions',
    ])
      for (const each of [held.current, held.draft])
        client
          .prepare(
            `insert into ${table} (id, based_on_id, drafted_at, approved, approved_at, starts_on, phases) values (?, ?, ?, ?, ?, ?, '[]')`
          )
          .run(
            each.id,
            each.basedOnId,
            Date.parse(each.draftedAt),
            each.approvedAt === null ? 0 : 1,
            each.approvedAt === null ? null : Date.parse(each.approvedAt),
            each.startsOn
          )
    const lists = [
      [
        {
          exercise: 'back-squat',
          sets: 3,
          reps: 6,
          seconds: null,
          eachSide: false,
          restSeconds: 180,
          kilograms: null,
          repsInReserve: 2,
        },
      ],
    ]

    migrate(db, { migrationsFolder: MIGRATIONS })
    const asked = heldSeasonPlansOf(db)
    await update(db, {
      current: { ...held.current, exerciseLists: lists },
      draft: { ...held.draft, exerciseLists: lists },
    })

    expect(asked).toBe(heldSeasonPlans(null, null))
    expect(readSeasonPlans(db).current?.exerciseLists).toEqual(lists)
  })
})

describe('a phone upgraded to the app that shows steps', () => {
  it('forgets the Versions it held without their steps, so the next Update brings them again', async () => {
    const client = new Database(':memory:')
    const db = drizzle({ client })
    migratedUpTo(db, '20261208175754_step-targets')
    const held = {
      current: version(CURRENT, null, '2026-12-02T08:00:00Z'),
      draft: version(DRAFT, CURRENT, null),
    }
    // As the older app stored them, with no column for the steps it never read.
    for (const table of [
      'confirmed_season_plan_versions',
      'season_plan_versions',
    ])
      for (const each of [held.current, held.draft])
        client
          .prepare(
            `insert into ${table} (id, based_on_id, drafted_at, approved, approved_at, starts_on, phases) values (?, ?, ?, ?, ?, ?, '[]')`
          )
          .run(
            each.id,
            each.basedOnId,
            Date.parse(each.draftedAt),
            each.approvedAt === null ? 0 : 1,
            each.approvedAt === null ? null : Date.parse(each.approvedAt),
            each.startsOn
          )
    const shared = {
      steps: [{ kind: 'steady', intensity: 'endurance' }],
      targets: [
        {
          sport: 'running' as const,
          intensity: 'endurance',
          zone: 2,
          pace: { low: 330, high: 368 },
        },
      ],
    }

    migrate(db, { migrationsFolder: MIGRATIONS })
    const asked = heldSeasonPlansOf(db)
    await update(db, {
      current: { ...held.current, ...shared },
      draft: { ...held.draft, ...shared },
    })

    expect(asked).toBe(heldSeasonPlans(null, null))
    expect(readSeasonPlans(db).current).toMatchObject(shared)
  })
})

// A Version never changes, so after each of these migrations the phone must ask for the Versions it held again, or the next Update would never bring what they lacked.
describe.each([
  {
    upTo: '20261209071705_trade-offs',
    keptOffline: false,
    brought: { tradeOffs: [{ code: 'strength-needs-gym', params: {} }] },
  },
  {
    upTo: '20261209115358_workout-reasons',
    keptOffline: true,
    brought: {
      reasons: [{ code: 'preferred-day', params: { weekday: 'sunday' } }],
    },
  },
])('a phone upgraded at $upTo', ({ upTo, keptOffline, brought }) => {
  it('asks for the Versions it held again, so the next Update brings what they lacked', async () => {
    const client = new Database(':memory:')
    const db = drizzle({ client })
    migratedUpTo(db, upTo)
    const held = version(DRAFT, null, null)
    for (const table of [
      'confirmed_season_plan_versions',
      'season_plan_versions',
    ])
      client
        .prepare(
          `insert into ${table} (id, based_on_id, drafted_at, approved, approved_at, starts_on, phases) values (?, null, ?, 0, null, ?, '[]')`
        )
        .run(held.id, Date.parse(held.draftedAt), held.startsOn)

    migrate(db, { migrationsFolder: MIGRATIONS })
    const asked = heldSeasonPlansOf(db)
    const offline = readSeasonPlans(db).draft
    await update(db, { current: null, draft: { ...held, ...brought } })

    expect(asked).toBe(heldSeasonPlans(null, null))
    expect(offline !== undefined).toBe(keptOffline)
    expect(readSeasonPlans(db).draft).toMatchObject(brought)
  })
})
