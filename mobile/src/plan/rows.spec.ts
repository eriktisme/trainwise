import {
  type Activity,
  heldSeasonPlans,
  type PlannedWorkout,
  SEASON_PLAN_FORMAT,
  SEASON_PLAN_FORMAT_KNOWN_PARAMETER,
  SEASON_PLAN_FORMAT_PARAMETER,
  type SeasonPlans,
  type SeasonPlanVersion,
} from '@repo/contracts'
import { cpSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import Database from 'better-sqlite3'
import { type BetterSQLite3Database, drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { saveCommand, sendWaiting } from '@/outbox/outbox'
import { type PhoneDatabase, runUpdate } from '@/update/update'

import { phase, workout } from './fixtures'
import {
  heldSeasonPlansOf,
  isDrafting,
  readSeasonPlans,
  readSentApprovals,
  readWaitingDraft,
} from './rows'
import { readNotPlanned } from './not-planned'
import { bandsOf } from './workout-detail'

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
const update = (
  db: PhoneDatabase,
  seasonPlans: SeasonPlans,
  activities: Activity[] = []
) =>
  runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: activities, removed: [] },
        seasonPlans,
        cursor: `cursor-${(pages += 1)}`,
        hasMore: false,
      },
    }),
  })

let made = 0
const save = (
  db: PhoneDatabase,
  name: 'approveSeasonPlan' | 'declineSeasonPlan' | 'draftSeasonPlan',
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

describe('declining a Draft on the phone', () => {
  const marathon = {
    kind: 'goal-event-added',
    name: 'Spring Marathon',
    date: '2027-04-11',
  }

  it('takes it off at once, with no signal, says what the plan leaves out, and puts it back when refused', async () => {
    const db = openDatabase()
    await update(db, {
      current: version(CURRENT, null, '2026-12-02T08:00:00Z'),
      draft: { ...version(DRAFT, CURRENT, null), changes: [marathon] },
    })
    const decline = save(db, 'declineSeasonPlan', { id: DRAFT })

    expect(shownIds(db)).toEqual({ current: CURRENT, draft: undefined })
    expect(readNotPlanned(db)?.changes).toEqual([marathon])

    await sendWaiting({
      db,
      post: async () => ({
        ok: true,
        data: {
          answers: [
            { id: decline, status: 'refused', reason: 'x', message: 'No.' },
          ],
        },
      }),
    })

    expect(shownIds(db)).toEqual({ current: CURRENT, draft: DRAFT })
    expect(readNotPlanned(db)).toBeUndefined()
  })

  it('never declines a first plan, which has none to keep', async () => {
    const db = openDatabase()
    await update(db, { current: null, draft: version(DRAFT, null, null) })

    save(db, 'declineSeasonPlan', { id: DRAFT })

    expect(shownIds(db)).toEqual({ current: undefined, draft: DRAFT })
  })
})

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

describe('the Draft that waits for the Athlete', () => {
  const current = version(CURRENT, null, '2026-12-02T08:00:00Z')

  it('waits beside the plan in force until it is declined or accepted on the phone', async () => {
    const db = openDatabase()
    await update(db, { current, draft: version(DRAFT, CURRENT, null) })
    expect(readWaitingDraft(db)?.id).toBe(DRAFT)

    save(db, 'declineSeasonPlan', { id: DRAFT })
    expect(readWaitingDraft(db)).toBeUndefined()

    const other = openDatabase()
    await update(other, { current, draft: version(DRAFT, CURRENT, null) })
    save(other, 'approveSeasonPlan', { id: DRAFT })
    expect(readWaitingDraft(other)).toBeUndefined()
  })

  it('leaves out a first plan, and one made from an older plan, which can no longer be accepted', async () => {
    const first = openDatabase()
    await update(first, { current: null, draft: version(DRAFT, null, null) })
    expect(readWaitingDraft(first)).toBeUndefined()

    const older = openDatabase()
    await update(older, {
      current,
      draft: version(DRAFT, '0193a1b2-0000-7000-8000-000000000009', null),
    })
    expect(readWaitingDraft(older)).toBeUndefined()
  })
})

const TODAY_RUN = '0193a1b2-0000-7000-8000-0000000000a1'
const TODAY_LIFT = '0193a1b2-0000-7000-8000-0000000000a2'
const FRIDAY = '0193a1b2-0000-7000-8000-0000000000a3'
const SATURDAY = '0193a1b2-0000-7000-8000-0000000000a4'
const KEPT = '0193a1b2-0000-7000-8000-000000000003'

const purpose = (aim: string) => ({ code: 'purpose', params: { aim } })
const run = (date: string, id: string) =>
  workout(date, 'running', 50, { id, steps: [0], reasons: [0] })
const bands = (intensity: string, low: number) => ({
  sport: 'running' as const,
  intensity,
  zone: 2,
  pace: { low, high: low + 30 },
})
const plan = (
  id: string,
  startsOn: string,
  workouts: PlannedWorkout[],
  parts: Partial<SeasonPlanVersion>,
  weekReasons?: number[]
): SeasonPlanVersion => ({
  ...version(id, id === DRAFT ? CURRENT : null, null),
  startsOn,
  phases: [
    {
      kind: 'base',
      startsOn: '2026-12-07',
      endsOn: '2026-12-13',
      weeks: [week(workouts, weekReasons)],
    },
  ],
  ...parts,
})
const week = (workouts: PlannedWorkout[], reasons?: number[]) => ({
  startsOn: '2026-12-07',
  kind: 'loading',
  trainingLoad: workouts.reduce((sum, w) => sum + (w.trainingLoad ?? 0), 0),
  minutes: workouts.reduce((sum, w) => sum + (w.minutes ?? 0), 0),
  workouts,
  ...(reasons === undefined ? {} : { reasons }),
})

// Today's run done on the watch, and Friday's ride done early, so both stay; Saturday is the Draft's.
const current = plan(
  CURRENT,
  '2026-12-07',
  [
    run('2026-12-09', TODAY_RUN),
    workout('2026-12-11', 'cycling', 90, { id: FRIDAY }),
    run('2026-12-12', SATURDAY),
  ],
  {
    approvedAt: '2026-12-02T08:00:00Z',
    steps: [{ kind: 'steady', intensity: 'endurance' }],
    targets: [bands('endurance', 330)],
    reasons: [purpose('aerobic')],
  }
)
const draft = plan(
  DRAFT,
  '2026-12-09',
  [
    workout('2026-12-09', 'strength', 40, {
      id: TODAY_LIFT,
      exerciseList: 0,
      reasons: [1],
    }),
    workout('2026-12-11', 'running', 30, { id: FRIDAY, steps: [0] }),
    workout('2026-12-12', 'running', 70, {
      id: SATURDAY,
      steps: [1],
      reasons: [0],
    }),
  ],
  {
    exerciseLists: [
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
    ],
    steps: [
      { kind: 'steady', intensity: 'recovery' },
      { kind: 'steady', intensity: 'threshold' },
    ],
    targets: [bands('recovery', 380), bands('threshold', 280)],
    reasons: [
      purpose('threshold'),
      purpose('strength'),
      // Judged on the Workouts the Draft filled the Week with, so it goes once today is kept.
      {
        code: 'long-too-short',
        params: { sport: 'running', minutes: 40, least: 50 },
      },
    ],
  },
  [2]
)
// As TrainWise sends the Version it approves in the Draft's place.
const kept = plan(
  KEPT,
  '2026-12-09',
  [
    run('2026-12-09', TODAY_RUN),
    workout('2026-12-11', 'cycling', 90, { id: FRIDAY }),
    workout('2026-12-12', 'running', 70, {
      id: SATURDAY,
      steps: [1],
      reasons: [1],
    }),
  ],
  {
    basedOnId: CURRENT,
    approvedAt: '2026-12-09T12:05:00Z',
    steps: [
      { kind: 'steady', intensity: 'endurance' },
      { kind: 'steady', intensity: 'threshold' },
    ],
    targets: [bands('endurance', 330), bands('threshold', 280)],
    reasons: [purpose('aerobic'), purpose('threshold')],
  }
)
const rideDoneEarly: Activity = {
  id: '0193a1b2-0000-7000-8000-0000000000c1',
  sport: 'cycling',
  name: 'Morning ride',
  startedAt: '2026-12-08T07:00:00Z',
  durationSeconds: 5400,
  distanceMeters: 40_000,
  match: {
    status: 'matched',
    workoutId: FRIDAY,
    workoutDate: '2026-12-11',
    comparison: {
      completion: 'completed',
      time: null,
      trainingLoad: null,
      steps: null,
    },
  },
}

// Each Workout as a screen shows it, with the steps, bands, exercises and reasons it names, and its Week's totals.
const shownWeek = (db: PhoneDatabase) => {
  const shown = readSeasonPlans(db).current
  if (shown === undefined) return undefined
  const [first] = shown.phases
  const [days] = first?.weeks ?? []
  return {
    trainingLoad: days?.trainingLoad,
    minutes: days?.minutes,
    reasons: days?.reasons?.map((at) => shown.reasons?.[at]),
    workouts: days?.workouts.map(
      ({ steps, exerciseList, reasons, ...rest }) => ({
        ...rest,
        steps: steps?.map((at) => {
          const step = shown.steps[at]
          return {
            ...step,
            bands:
              step === undefined
                ? undefined
                : bandsOf(rest.sport, step, shown.targets),
          }
        }),
        exercises:
          exerciseList === undefined
            ? undefined
            : shown.exerciseLists[exerciseList],
        reasons: reasons?.map((at) => shown.reasons?.[at]),
      })
    ),
  }
}

describe('approving a Draft made mid-season', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps every earlier Week as the plan had it, and its Phase counting on', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 9, 12))
    const db = openDatabase()
    const [drafted] = phase('base', '2026-12-07', 2).weeks
    // Its first day is Wednesday, so it plans nothing on Tuesday.
    const firstWeek = drafted && {
      ...drafted,
      workouts: drafted.workouts.filter(({ date }) => date >= '2026-12-09'),
    }
    await update(db, {
      current: {
        ...version(CURRENT, null, '2026-11-23T08:00:00Z'),
        startsOn: '2026-11-23',
        phases: [phase('base', '2026-11-23', 4)],
      },
      draft: {
        ...version(DRAFT, CURRENT, null),
        startsOn: '2026-12-09',
        phases: [
          {
            ...phase('base', '2026-12-07', 2),
            weeks: [
              ...(firstWeek ? [firstWeek] : []),
              ...phase('base', '2026-12-14', 1).weeks,
            ],
          },
        ],
      },
    })

    save(db, 'approveSeasonPlan', { id: DRAFT })

    const shown = readSeasonPlans(db).current
    expect(shown?.startsOn).toBe('2026-11-23')
    expect(shown?.phases.map(({ kind }) => kind)).toEqual(['base'])
    expect(
      shown?.phases[0]?.weeks.map(({ startsOn, workouts }) => [
        startsOn,
        workouts.map(({ date }) => date),
      ])
    ).toEqual([
      ['2026-11-23', ['2026-11-24', '2026-11-28']],
      ['2026-11-30', ['2026-12-01', '2026-12-05']],
      ['2026-12-07', ['2026-12-08', '2026-12-12']],
      ['2026-12-14', ['2026-12-15', '2026-12-19']],
    ])
  })
})

describe('approving a Draft offline on a day already begun', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps today and a day done early as the current plan has them, so the Update changes nothing', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 9, 12))
    const db = openDatabase()
    await update(db, { current, draft }, [rideDoneEarly])
    const before = shownWeek(db)

    save(db, 'approveSeasonPlan', { id: DRAFT })
    const offline = shownWeek(db)
    await update(db, { current: kept, draft: null })

    expect(offline?.workouts?.slice(0, 2)).toEqual(
      before?.workouts?.slice(0, 2)
    )
    expect(offline).toEqual(shownWeek(db))
  })

  it("shows today's run with the paces it was planned with and Saturday's with the new Threshold's, as TrainWise then sends them", async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 9, 12))
    const db = openDatabase()
    const faster = plan(DRAFT, '2026-12-09', [run('2026-12-12', SATURDAY)], {
      steps: [{ kind: 'steady', intensity: 'endurance' }],
      targets: [bands('endurance', 315)],
      reasons: [purpose('aerobic')],
    })
    // The first bands for each Sport and intensity are the last Workouts', and today's names its own.
    const keptToday = plan(
      KEPT,
      '2026-12-09',
      [run('2026-12-09', TODAY_RUN), run('2026-12-12', SATURDAY)].map(
        (each, at) => ({ ...each, steps: [at] })
      ),
      {
        basedOnId: CURRENT,
        approvedAt: '2026-12-09T12:05:00Z',
        steps: [
          { kind: 'steady', intensity: 'endurance', targets: 1 },
          { kind: 'steady', intensity: 'endurance' },
        ],
        targets: [bands('endurance', 315), bands('endurance', 330)],
        reasons: [purpose('aerobic')],
      }
    )
    await update(db, { current, draft: faster })

    save(db, 'approveSeasonPlan', { id: DRAFT })
    const offline = shownWeek(db)
    await update(db, { current: keptToday, draft: null })

    expect(
      offline?.workouts?.map(({ steps }) => steps?.[0]?.bands?.pace?.low)
    ).toEqual([330, 315])
    expect(offline).toEqual(shownWeek(db))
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

    // Sent by an API older than formats, so named older than any it sends.
    expect(heldSeasonPlansOf(db)).toEqual({
      seasonPlans: heldSeasonPlans(CURRENT, DRAFT),
      [SEASON_PLAN_FORMAT_PARAMETER]: '0',
      [SEASON_PLAN_FORMAT_KNOWN_PARAMETER]: `${SEASON_PLAN_FORMAT}`,
    })
  })

  it('takes a held Version sent again in a newer format, and names it in that format', async () => {
    const db = openDatabase()
    const held = version(DRAFT, null, null)
    const brought = {
      reasons: [{ code: 'preferred-day', params: { weekday: 'sunday' } }],
    }
    await update(db, {
      current: null,
      draft: { ...held, format: SEASON_PLAN_FORMAT - 1 },
    })

    await update(db, {
      current: null,
      draft: { ...held, ...brought, format: SEASON_PLAN_FORMAT },
    })

    expect(readSeasonPlans(db).draft).toMatchObject(brought)
    expect(heldSeasonPlansOf(db)[SEASON_PLAN_FORMAT_PARAMETER]).toBe(
      `${SEASON_PLAN_FORMAT}`
    )
  })

  it('names a Version sent in a newer format than it keeps in its own, so it comes again once the app keeps more', async () => {
    const db = openDatabase()

    await update(db, {
      current: null,
      draft: { ...version(DRAFT, null, null), format: SEASON_PLAN_FORMAT + 1 },
    })

    expect(heldSeasonPlansOf(db)[SEASON_PLAN_FORMAT_PARAMETER]).toBe(
      `${SEASON_PLAN_FORMAT}`
    )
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

    expect(asked).toEqual({ seasonPlans: heldSeasonPlans(null, null) })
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

    expect(asked).toEqual({ seasonPlans: heldSeasonPlans(null, null) })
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
  {
    upTo: '20261211193103_step-bands',
    keptOffline: true,
    // Held with its reasons, as every phone since `workout-reasons` holds a Version.
    withReasons: true,
    brought: {
      steps: [{ kind: 'steady', intensity: 'endurance', targets: 1 }],
      targets: [
        bands('endurance', 300),
        { ...bands('endurance', 330), zone: 3 },
      ],
    },
  },
])(
  'a phone upgraded at $upTo',
  ({ upTo, keptOffline, withReasons, brought }) => {
    it('asks for the Versions it held again, so the next Update brings what they lacked', async () => {
      const client = new Database(':memory:')
      const db = drizzle({ client })
      migratedUpTo(db, upTo)
      const held = version(DRAFT, null, null)
      for (const table of [
        'confirmed_season_plan_versions',
        'season_plan_versions',
      ]) {
        client
          .prepare(
            `insert into ${table} (id, based_on_id, drafted_at, approved, approved_at, starts_on, phases) values (?, null, ?, 0, null, ?, '[]')`
          )
          .run(held.id, Date.parse(held.draftedAt), held.startsOn)
        if (withReasons === true)
          client.prepare(`update ${table} set reasons = '[]'`).run()
      }

      migrate(db, { migrationsFolder: MIGRATIONS })
      const asked = heldSeasonPlansOf(db)
      const offline = readSeasonPlans(db).draft
      await update(db, { current: null, draft: { ...held, ...brought } })

      expect(asked).toEqual({ seasonPlans: heldSeasonPlans(null, null) })
      expect(offline !== undefined).toBe(keptOffline)
      expect(readSeasonPlans(db).draft).toMatchObject(brought)
    })
  }
)
