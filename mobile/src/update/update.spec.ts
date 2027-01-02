import type {
  Activity,
  Entitlement,
  Forecast,
  Thresholds,
  UpdatePage,
} from '@repo/contracts'
import { cpSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import Database from 'better-sqlite3'
import { desc, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import type { ApiResult } from '@/api/client'
import { readConversation, startTurn } from '@/coach/rows'
import { planStays, readEnded } from '@/subscription/entitlement'
import { reportErrorsTo } from '@/crash-reports/report'
import * as schema from '@/db/schema'
import { readForecasts, readForecastStates } from '@/forecast/rows'
import { saveCommand, sendWaiting } from '@/outbox/outbox'

import {
  readFuellingTicks,
  readRaceAnswers,
  readRaceWeeks,
  saveRaceAnswer,
  toggleTick,
} from '@/race-week/rows'

import { sampleReadiness, sampleWellness } from '@/readiness/fixtures'
import { readReadiness, readWellness } from '@/readiness/rows'
import { readThresholdHistory } from '@/thresholds/history'

import { describeLastUpdated } from './last-updated'
import { screenState, whyNotHere } from './screen-state'
import { readImportProgress, runUpdate, type PhoneDatabase } from './update'

// The same migrations the app runs on the phone, against SQLite in Node.
const openDatabase = (): PhoneDatabase => {
  const db = drizzle({ client: new Database(':memory:') })
  migrate(db, {
    migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
  })
  return db
}

const activity = (id: string, name: string, startedAt: string): Activity => ({
  id,
  sport: 'running',
  name,
  startedAt,
  durationSeconds: 3600,
  distanceMeters: 10_000,
})

const page = (
  cursor: string,
  activities: Partial<UpdatePage['activities']>,
  hasMore = false
): UpdatePage => ({
  activities: { changed: [], removed: [], ...activities },
  cursor,
  hasMore,
})

const EASY = '0193a1b2-0000-7000-8000-000000000001'
const LONG = '0193a1b2-0000-7000-8000-000000000002'

/** Answers each call with the next result, and records the cursor it was asked with. */
const api = (...results: ApiResult<UpdatePage>[]) => {
  const cursors: (string | null)[] = []
  const fetchPage = async (cursor: string | null) => {
    cursors.push(cursor)
    const result = results.shift()
    if (result === undefined)
      throw new Error('asked for more pages than planned')
    return result
  }
  return { fetchPage, cursors }
}

const names = (db: PhoneDatabase) =>
  db
    .select({ name: schema.activities.name })
    .from(schema.activities)
    .orderBy(desc(schema.activities.startedAt))
    .all()
    .map(({ name }) => name)

const now = () => new Date('2026-12-07T09:30:00Z')

const updateState = (db: PhoneDatabase) =>
  db.select().from(schema.updateState).get()

const updatedAt = (db: PhoneDatabase) => updateState(db)?.updatedAt ?? null

describe('runUpdate', () => {
  it('keeps what the API sent, so the screens have it with no signal', async () => {
    const db = openDatabase()
    const { fetchPage } = api({
      ok: true,
      data: page('c1', {
        changed: [
          activity(EASY, 'Easy run', '2026-12-05T07:00:00Z'),
          activity(LONG, 'Long run', '2026-12-06T08:00:00Z'),
        ],
      }),
    })

    expect(await runUpdate({ db, fetchPage })).toEqual({ ok: true })
    expect(names(db)).toEqual(['Long run', 'Easy run'])
  })

  it('keeps which Workout each Activity carried out and how it compared, and none for one waiting for an answer', async () => {
    const db = openDatabase()
    const workoutId = '0193a1b2-0000-7000-8000-0000000000b1'
    const comparison = {
      completion: 'completed',
      time: null,
      trainingLoad: null,
      steps: null,
    } as const
    const { fetchPage } = api({
      ok: true,
      data: page('c1', {
        changed: [
          {
            ...activity(EASY, 'Easy run', '2026-12-05T07:00:00Z'),
            match: {
              status: 'matched',
              workoutId,
              workoutDate: '2026-12-05',
              comparison,
            },
          },
          {
            ...activity(LONG, 'Long run', '2026-12-06T08:00:00Z'),
            match: { status: 'unmatched' },
          },
        ],
      }),
    })

    await runUpdate({ db, fetchPage })

    expect(
      db
        .select({
          id: schema.activities.id,
          workoutId: schema.activities.workoutId,
          match: schema.activities.match,
        })
        .from(schema.activities)
        .orderBy(schema.activities.startedAt)
        .all()
    ).toEqual([
      {
        id: EASY,
        workoutId,
        match: {
          status: 'matched',
          workoutId,
          workoutDate: '2026-12-05',
          comparison,
        },
      },
      { id: LONG, workoutId: null, match: { status: 'unmatched' } },
    ])
  })

  it('applies a later change and removal to what it already has', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      {
        ok: true,
        data: page('c1', {
          changed: [
            activity(EASY, 'Easy run', '2026-12-05T07:00:00Z'),
            activity(LONG, 'Long run', '2026-12-06T08:00:00Z'),
          ],
        }),
      },
      {
        ok: true,
        data: page('c2', {
          changed: [activity(EASY, 'Recovery run', '2026-12-05T07:00:00Z')],
          removed: [LONG],
        }),
      }
    )

    await runUpdate({ db, fetchPage })
    await runUpdate({ db, fetchPage })

    expect(names(db)).toEqual(['Recovery run'])
  })

  it('asks only for what changed since the last page it stored', async () => {
    const db = openDatabase()
    const { fetchPage, cursors } = api(
      { ok: true, data: page('c1', {}, true) },
      { ok: true, data: page('c2', {}) },
      { ok: true, data: page('c3', {}) }
    )

    await runUpdate({ db, fetchPage })
    await runUpdate({ db, fetchPage })

    expect(cursors).toEqual([null, 'c1', 'c2'])
  })

  it('keeps the pages it stored when the signal drops, and carries on from them', async () => {
    const db = openDatabase()
    const { fetchPage, cursors } = api(
      {
        ok: true,
        data: page(
          'c1',
          { changed: [activity(EASY, 'Easy run', '2026-12-05T07:00:00Z')] },
          true
        ),
      },
      { ok: false, reason: 'offline' },
      { ok: true, data: page('c2', {}) }
    )

    expect(await runUpdate({ db, fetchPage })).toEqual({
      ok: false,
      reason: 'offline',
    })
    expect(names(db)).toEqual(['Easy run'])

    await runUpdate({ db, fetchPage })
    expect(cursors).toEqual([null, 'c1', 'c1'])
  })

  it('says it is up to date only once it has caught up with every page', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: true, data: page('c1', {}, true) },
      { ok: false, reason: 'offline' },
      { ok: true, data: page('c2', {}) }
    )

    await runUpdate({ db, fetchPage, now })
    expect(updatedAt(db)).toBeNull()

    await runUpdate({ db, fetchPage, now })
    expect(updatedAt(db)).toEqual(now())
  })

  it('remembers why the last try failed until one works, so a screen can say so', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: false, reason: 'offline' },
      { ok: true, data: page('c1', {}) }
    )

    await runUpdate({ db, fetchPage })
    expect(updateState(db)?.failure).toBe('offline')

    await runUpdate({ db, fetchPage })
    expect(updateState(db)?.failure).toBeNull()
  })

  it('shows no failure when the API only asks it to slow down', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: true, data: page('c1', {}) },
      { ok: false, reason: 'rate limited' }
    )

    await runUpdate({ db, fetchPage })
    const outcome = await runUpdate({ db, fetchPage })

    expect(outcome).toEqual({ ok: false, reason: 'rate limited' })
    expect(
      describeLastUpdated(updateState(db), new Date(Date.now() + 1000))
    ).not.toMatch(/could not|offline/i)
  })

  it('starts over from the beginning when the API cannot read its cursor', async () => {
    const db = openDatabase()
    const { fetchPage, cursors } = api(
      { ok: true, data: page('c1', {}) },
      { ok: false, reason: 'rejected', status: 400 },
      { ok: true, data: page('c2', {}) }
    )

    await runUpdate({ db, fetchPage })

    expect(await runUpdate({ db, fetchPage })).toEqual({ ok: true })
    expect(cursors).toEqual([null, 'c1', null])
  })

  it('stops when a page promises more without moving on', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: true, data: page('c1', {}, true) },
      { ok: true, data: page('c1', {}, true) }
    )

    expect(await runUpdate({ db, fetchPage })).toEqual({
      ok: false,
      reason: 'failed',
    })
  })
})

const whyAfter = async (result: ApiResult<UpdatePage>) => {
  const db = openDatabase()
  await runUpdate({ db, fetchPage: api(result).fetchPage })
  expect(screenState(false, updateState(db))).toBe('failed')
  return whyNotHere(updateState(db)?.failure, {
    title: 'Your race did not come in',
    what: 'your race',
  }).message
}

describe('a page the phone cannot store', () => {
  const broken = page('c2', {
    changed: [
      { ...activity(LONG, 'Long run', '2026-12-06T08:00:00Z'), name: null },
    ] as never,
  })

  it('keeps what the phone had, says so on the screen and to Sentry, and goes on once a page can be stored', async () => {
    const db = openDatabase()
    const reported: unknown[] = []
    reportErrorsTo((error) => reported.push(error))
    const first = page('c1', {
      changed: [activity(EASY, 'Easy run', '2026-12-05T07:00:00Z')],
    })
    const mended = page('c3', {
      changed: [activity(LONG, 'Long run', '2026-12-06T08:00:00Z')],
    })
    const { fetchPage, cursors } = api(
      { ok: true, data: first },
      { ok: true, data: broken },
      { ok: true, data: mended }
    )
    await runUpdate({ db, fetchPage, now })

    const outcome = await runUpdate({ db, fetchPage, now })

    expect(outcome).toEqual({ ok: false, reason: 'failed' })
    expect(names(db)).toEqual(['Easy run'])
    expect(describeLastUpdated(updateState(db), now())).toContain(
      'Could not update'
    )
    expect(reported).toHaveLength(1)

    expect(await runUpdate({ db, fetchPage, now })).toEqual({ ok: true })
    expect(cursors).toEqual([null, 'c1', 'c1'])
    expect(names(db)).toEqual(['Long run', 'Easy run'])
  })

  it('never blames TrainWise on a new phone, whose first Update it could not store', async () => {
    expect(await whyAfter({ ok: true, data: broken })).toContain(
      'Could not update'
    )
    expect(await whyAfter({ ok: false, reason: 'failed' })).toContain(
      'went wrong at TrainWise'
    )
  })

  it('still answers that it failed when the phone can write nothing at all, so the next try comes', async () => {
    const db = openDatabase()
    db.run(
      sql`create trigger full before insert on update_state begin select raise(abort, 'full'); end`
    )

    const { fetchPage } = api({ ok: true, data: page('c1', {}) })

    expect(await runUpdate({ db, fetchPage })).toEqual({
      ok: false,
      reason: 'failed',
    })
  })
})

describe('what is on the watch and what was missed, on the phone', () => {
  const SENT = '0193a1b2-0000-7000-8000-0000000000d1'
  const FAILED = '0193a1b2-0000-7000-8000-0000000000d2'
  const MISSED = '0193a1b2-0000-7000-8000-0000000000e1'

  it('keeps the Deliveries, Missed Workouts and Workout Options each page carries, replacing them whole', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      {
        ok: true,
        data: {
          ...page('c1', {}),
          deliveries: [
            {
              workoutId: SENT,
              date: '2026-12-09',
              status: 'sending',
              failure: null,
              updatedAt: '2026-12-08T06:50:00Z',
            },
            {
              workoutId: FAILED,
              date: '2026-12-10',
              status: 'failed',
              failure: 'unreachable',
              updatedAt: '2026-12-08T06:52:00Z',
            },
          ],
          missedWorkouts: [
            {
              workoutId: MISSED,
              date: '2026-12-07',
              reasons: [{ code: 'skipped', params: { why: 'no-room' } }],
            },
          ],
          workoutOptions: [{ workoutId: SENT, options: [] }],
        },
      },
      {
        ok: true,
        data: {
          ...page('c2', {}),
          deliveries: [
            {
              workoutId: SENT,
              date: '2026-12-09',
              status: 'sent',
              failure: null,
              updatedAt: '2026-12-08T06:51:00Z',
            },
          ],
          missedWorkouts: [],
          workoutOptions: [],
        },
      }
    )

    await runUpdate({ db, fetchPage })
    const first = db.select().from(schema.missedWorkouts).all()
    const options = db.select().from(schema.workoutOptions).all()
    await runUpdate({ db, fetchPage })

    expect(first).toEqual([
      {
        workoutId: MISSED,
        date: '2026-12-07',
        reasons: [{ code: 'skipped', params: { why: 'no-room' } }],
      },
    ])
    expect(db.select().from(schema.workoutDeliveries).all()).toEqual([
      {
        workoutId: SENT,
        date: '2026-12-09',
        status: 'sent',
        failure: null,
        updatedAt: new Date('2026-12-08T06:51:00Z'),
      },
    ])
    expect(db.select().from(schema.missedWorkouts).all()).toEqual([])
    expect(options.map(({ workoutId }) => workoutId)).toEqual([SENT])
    expect(db.select().from(schema.workoutOptions).all()).toEqual([])
  })

  it('keeps them when an older API says nothing about them', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      {
        ok: true,
        data: {
          ...page('c1', {}),
          missedWorkouts: [{ workoutId: MISSED, date: '2026-12-07' }],
        },
      },
      { ok: true, data: page('c2', {}) }
    )

    await runUpdate({ db, fetchPage })
    await runUpdate({ db, fetchPage })

    expect(db.select().from(schema.missedWorkouts).all()).toHaveLength(1)
  })
})

const raceWeek = (goalEventId: string, date: string) => ({
  goalEventId,
  date,
  daysToGo: 4,
  expectedMinutes: 50,
  pacing: [],
  taper: [],
  fuelling: [{ code: 'breakfast', when: 'morning', params: {} }],
})

const on = (day: number) => () => new Date(2026, 11, day, 12)
const kept = (db: PhoneDatabase) => [
  readFuellingTicks(db).map(({ goalEventId }) => goalEventId),
  readRaceAnswers(db).map(({ goalEventId }) => goalEventId),
]

describe('Race Weeks on the phone', () => {
  const TEN_K = raceWeek('0193a1b2-0000-7000-8000-0000000000f1', '2026-12-11')
  const HALF = raceWeek('0193a1b2-0000-7000-8000-0000000000f2', '2026-12-13')
  const KNEE = {
    pain: '0193a1b2-0000-7000-8000-0000000000f3',
    reportedOn: '2026-12-09',
    restriction: 'no-running',
  }

  it('keeps the ticks and answers of a Race Week that drops out for a while, and forgets them once its day has passed', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: true, data: { ...page('c1', {}), raceWeeks: [TEN_K, HALF] } },
      { ok: true, data: page('c2', {}) },
      { ok: true, data: { ...page('c3', {}), raceWeeks: [HALF] } },
      { ok: true, data: { ...page('c4', {}), raceWeeks: [HALF] } }
    )

    await runUpdate({ db, fetchPage, now: on(10) })
    for (const week of [TEN_K, HALF]) {
      toggleTick(db, week, 'breakfast', true)
      saveRaceAnswer(db, week, KNEE, 'racing')
    }
    await runUpdate({ db, fetchPage, now: on(10) })
    expect(readRaceWeeks(db)).toHaveLength(2)
    await runUpdate({ db, fetchPage, now: on(10) })
    expect(kept(db)).toEqual([
      [TEN_K.goalEventId, HALF.goalEventId],
      [TEN_K.goalEventId, HALF.goalEventId],
    ])
    await runUpdate({ db, fetchPage, now: on(12) })

    expect(kept(db)).toEqual([[HALF.goalEventId], [HALF.goalEventId]])
  })
})

const forecastOf = (goalEventId: string): Forecast => ({
  goalEventId,
  day: '2026-12-10',
  confidence: 'medium',
  today: { fastestSeconds: 6760, likelySeconds: 6900, slowestSeconds: 7040 },
  onTheDay: {
    fastestSeconds: 6360,
    likelySeconds: 6720,
    slowestSeconds: 7080,
  },
  targets: [],
  factors: [],
  gaps: [],
  improvements: [],
  history: [],
})
const TEN_K_ID = '0193a1b2-0000-7000-8000-0000000000aa'
const HALF_ID = '0193a1b2-0000-7000-8000-0000000000bb'
const heldForecasts = (db: PhoneDatabase) =>
  readForecasts(db).map(({ goalEventId }) => goalEventId)

describe('Forecasts on the phone', () => {
  it("replaces them with the last page's list, so a removed or passed Goal Event's goes, and keeps them through a page without it", async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      {
        ok: true,
        data: {
          ...page('c1', {}),
          forecasts: [forecastOf(TEN_K_ID), forecastOf(HALF_ID)],
        },
      },
      { ok: true, data: page('c2', {}) },
      {
        ok: true,
        data: { ...page('c3', {}), forecasts: [forecastOf(HALF_ID)] },
      }
    )

    await runUpdate({ db, fetchPage })
    await runUpdate({ db, fetchPage })
    expect(new Set(heldForecasts(db))).toEqual(new Set([TEN_K_ID, HALF_ID]))
    await runUpdate({ db, fetchPage })

    expect(heldForecasts(db)).toEqual([HALF_ID])
  })

  it("reads a changed Goal Event's Forecast as being worked out again, sent or not, until the Update after the change brings its new one", async () => {
    const db = openDatabase()
    const withForecast = (cursor: string): ApiResult<UpdatePage> => ({
      ok: true,
      data: { ...page(cursor, {}), forecasts: [forecastOf(HALF_ID)] },
    })
    const CHANGE = '0193a1b2-0000-7000-8000-0000000000cc'
    await runUpdate({ db, fetchPage: api(withForecast('c1')).fetchPage })

    saveCommand(db, {
      id: CHANGE,
      name: 'changeGoalEvent',
      payload: {
        id: HALF_ID,
        name: 'Half marathon',
        date: '2027-03-14',
        sport: 'running',
        distanceMeters: 21_100,
        priority: 'A',
        minimumTarget: { kind: 'time', seconds: 6600 },
        stretchTarget: null,
      },
      createdAt: new Date(),
    })
    expect(readForecastStates(db).get(HALF_ID)).toBe('changed')
    await sendWaiting({
      db,
      post: async () => ({
        ok: true,
        data: { answers: [{ id: CHANGE, status: 'accepted' }] },
      }),
    })
    expect(readForecastStates(db).get(HALF_ID)).toBe('changed')
    await runUpdate({ db, fetchPage: api(withForecast('c2')).fetchPage })

    expect(readForecastStates(db).get(HALF_ID)).toMatchObject({
      goalEventId: HALF_ID,
    })
  })
})

describe('the Import on the phone', () => {
  const running = {
    status: 'running' as const,
    activities: 500,
    startedAt: '2026-12-07T09:00:00.000Z',
    finishedAt: null,
  }

  it('keeps the Import each page carries, and follows it while it runs', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: true, data: { ...page('c1', {}), import: running } },
      {
        ok: true,
        data: {
          ...page('c2', {}),
          import: {
            ...running,
            status: 'done',
            activities: 1037,
            finishedAt: '2026-12-07T09:02:00.000Z',
          },
        },
      }
    )

    await runUpdate({ db, fetchPage })
    const partWay = readImportProgress(db)
    await runUpdate({ db, fetchPage })
    const finished = readImportProgress(db)

    expect(partWay).toMatchObject({ status: 'running', activities: 500 })
    expect(finished).toMatchObject({
      status: 'done',
      activities: 1037,
      finishedAt: new Date('2026-12-07T09:02:00.000Z'),
    })
  })

  it('forgets the Import once the API says there is none, such as after a disconnect', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: true, data: { ...page('c1', {}), import: running } },
      { ok: true, data: { ...page('c2', {}), import: null } }
    )

    await runUpdate({ db, fetchPage })
    await runUpdate({ db, fetchPage })

    expect(readImportProgress(db)).toBeUndefined()
  })

  it('leaves the Import as it was when an older API says nothing about it', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      { ok: true, data: { ...page('c1', {}), import: running } },
      { ok: true, data: page('c2', {}) }
    )

    await runUpdate({ db, fetchPage })
    await runUpdate({ db, fetchPage })

    expect(readImportProgress(db)).toMatchObject({ activities: 500 })
  })
})

const THRESHOLDS: Thresholds = {
  restingHeartRate: 48,
  mirroredAt: '2026-12-07T03:30:00.000Z',
  sports: [
    {
      sport: 'cycling',
      thresholdPace: null,
      thresholdPower: 248,
      thresholdHeartRate: 163,
      maxHeartRate: 182,
      paceZones: [],
      powerZones: [
        { name: 'Recovery', upTo: 55 },
        { name: null, upTo: null },
      ],
      heartRateZones: [{ name: null, upTo: 182 }],
      setAt: '2026-09-03T18:12:00.000Z',
    },
  ],
}

const withThresholds = (
  cursor: string,
  thresholds: Thresholds | null | undefined
): ApiResult<UpdatePage> => ({
  ok: true,
  data: { ...page(cursor, {}), thresholds },
})

const thresholdsOnPhone = (db: PhoneDatabase) => ({
  profile: db.select().from(schema.athleteProfile).all(),
  sports: db.select().from(schema.sportThresholds).all(),
})

describe('runUpdate, for Thresholds and Zones', () => {
  it('keeps them exactly as the API sent them, so the profile opens with no signal', async () => {
    const db = openDatabase()
    const { fetchPage } = api(withThresholds('c1', THRESHOLDS))

    await runUpdate({ db, fetchPage })

    expect(thresholdsOnPhone(db)).toEqual({
      profile: [
        {
          id: 1,
          restingHeartRate: 48,
          thresholdsMirroredAt: new Date('2026-12-07T03:30:00Z'),
        },
      ],
      sports: [
        {
          ...THRESHOLDS.sports[0],
          setAt: new Date('2026-09-03T18:12:00Z'),
        },
      ],
    })
  })

  it('replaces them whole, dropping a Sport Intervals.icu no longer has', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      withThresholds('c1', THRESHOLDS),
      withThresholds('c2', {
        ...THRESHOLDS,
        mirroredAt: '2026-12-08T03:30:00.000Z',
        sports: [],
      })
    )

    await runUpdate({ db, fetchPage })
    await runUpdate({ db, fetchPage })

    expect(thresholdsOnPhone(db).sports).toEqual([])
  })

  it('keeps what it has when an older API sends none', async () => {
    const db = openDatabase()
    const { fetchPage } = api(
      withThresholds('c1', THRESHOLDS),
      withThresholds('c2', undefined)
    )

    await runUpdate({ db, fetchPage })
    await runUpdate({ db, fetchPage })

    expect(thresholdsOnPhone(db).sports).toHaveLength(1)
  })
})

const change = (value: number, setAt: string) => ({
  sport: 'cycling' as const,
  measure: 'power',
  value,
  setAt,
})

describe('the Threshold history on the phone', () => {
  it('replaces it whole, and keeps it when a page carries none', async () => {
    const db = openDatabase()
    const history = (...given: ReturnType<typeof change>[]) => ({
      ok: true as const,
      data: { ...page('c', {}), thresholdHistory: given },
    })
    const { fetchPage } = api(
      history(change(280, '2026-10-03T06:00:00.000Z')),
      { ok: true, data: page('c', {}) },
      history(
        change(280, '2026-10-03T06:00:00.000Z'),
        change(290, '2026-11-02T06:00:00.000Z')
      )
    )
    const values = () => readThresholdHistory(db).map(({ value }) => value)

    await runUpdate({ db, fetchPage })
    await runUpdate({ db, fetchPage })
    expect(values()).toEqual([280])

    await runUpdate({ db, fetchPage })
    expect(values()).toEqual([280, 290])
  })
})

describe('runUpdate, emptying a table', () => {
  // SQLite empties a table told to delete with no WHERE without calling its change hook, so a screen would keep the rows.
  it('empties tables in a way screens hear of, such as the Chosen Sports TrainWise no longer holds', async () => {
    const client = new Database(':memory:')
    const statements: { query: string; params: unknown[] }[] = []
    const db = drizzle({
      client,
      logger: {
        logQuery: (query, params) => statements.push({ query, params }),
      },
    })
    migrate(db, {
      migrationsFolder: new URL('../db/migrations', import.meta.url).pathname,
    })
    const chosen = { sports: ['running' as const] }
    const { fetchPage } = api(
      {
        ok: true,
        data: { ...page('c1', {}), chosenSports: chosen, goalEvents: [] },
      },
      {
        ok: true,
        data: {
          ...page('c2', {}),
          chosenSports: null,
          goalEvents: [],
          import: null,
          thresholds: null,
          availability: null,
          interruptions: [],
          seasonPlans: { current: null, draft: null },
          deliveries: [],
          missedWorkouts: [],
        },
      }
    )
    await runUpdate({ db, fetchPage, now })
    statements.length = 0
    await runUpdate({ db, fetchPage, now })

    expect(db.select().from(schema.chosenSports).all()).toEqual([])
    const truncating = statements.filter(({ query, params }) =>
      client
        .prepare(`explain ${query}`)
        .all(...params)
        .some((step) => (step as { opcode: string }).opcode === 'Clear')
    )
    expect(truncating.map(({ query }) => query)).toEqual([])
  })
})

describe('a phone upgraded to the app that asks which Sports to train', () => {
  it('counts as not caught up until an Update says whether the Athlete chose, so setup never asks over a choice made elsewhere', async () => {
    const MIGRATIONS = new URL('../db/migrations', import.meta.url).pathname
    const before = mkdtempSync(join(tmpdir(), 'migrations-'))
    for (const name of readdirSync(MIGRATIONS))
      if (name < '20261208203450_chosen-sports')
        cpSync(join(MIGRATIONS, name), join(before, name), { recursive: true })
    const client = new Database(':memory:')
    const db = drizzle({ client })
    migrate(db, { migrationsFolder: before })
    client
      .prepare(
        `insert into update_state (id, cursor, updated_at) values (1, 'c1', ?)`
      )
      .run(Date.parse('2026-12-01T08:00:00Z'))

    migrate(db, { migrationsFolder: MIGRATIONS })

    expect(updatedAt(db)).toBeNull()
    const { fetchPage } = api({
      ok: true,
      data: { ...page('c2', {}), chosenSports: { sports: ['cycling'] } },
    })
    await runUpdate({ db, fetchPage, now })
    expect(updatedAt(db)).toEqual(now())
    expect(db.select().from(schema.chosenSports).all()).toEqual([
      { id: 1, sports: ['cycling'], strengthFocus: 'lower body' },
    ])
  })
})

describe('Conversations with the Coach on the phone', () => {
  it('keeps each settled turn a page brings, replacing the copy the phone streamed by its ID', async () => {
    const asked = {
      id: '0193a1b2-0000-7000-8000-0000000000a1',
      conversationId: '0193a1b2-0000-7000-8000-0000000000c1',
      question: 'Can Thursday’s run move?',
      askedAt: new Date('2026-12-07T08:00:00Z'),
    }
    const db = openDatabase()
    startTurn(db, asked)
    const settled = {
      ...asked,
      askedAt: asked.askedAt.toISOString(),
      answer: 'Friday works.',
      outcome: 'answered' as const,
      tools: ['propose_workout_option'],
      proposalIds: ['0193a1b2-0000-7000-8000-0000000000b1'],
      painDrafts: [],
      timeOffDrafts: [],
      card: null,
      insightId: null,
      activityId: null,
    }
    const { fetchPage } = api({
      ok: true,
      data: {
        ...page('p1c1', {}),
        coachTurns: [{ ...settled, stopped: false }],
      },
    })

    await runUpdate({ db, fetchPage, now })

    expect(readConversation(db, asked.conversationId)).toEqual([
      {
        ...settled,
        askedAt: asked.askedAt,
        resumesOn: null,
        painAnswers: {},
        timeOffAnswers: {},
        card: null,
      },
    ])
  })
})

it('keeps when the Coach’s limit was raised until a last page says otherwise', async () => {
  const db = openDatabase()
  const raisedAt = '2026-12-07T09:00:00.000Z'
  const held = () => updateState(db)?.coachLimitRaisedAt?.toISOString()
  const { fetchPage } = api(
    { ok: true, data: { ...page('c1', {}), coachLimitRaisedAt: raisedAt } },
    { ok: true, data: page('c2', {}) },
    { ok: true, data: { ...page('c3', {}), coachLimitRaisedAt: null } }
  )

  await runUpdate({ db, fetchPage, now })
  await runUpdate({ db, fetchPage, now })
  const unsaid = held()
  await runUpdate({ db, fetchPage, now })

  expect(unsaid).toBe(raisedAt)
  expect(held()).toBeUndefined()
})

describe('Readiness on the phone', () => {
  it('replaces Readiness and its week with the last page’s, never merging, and keeps them while a page leaves them out', async () => {
    const db = openDatabase()
    const monday = sampleReadiness('2026-12-07', '2026-12-05')
    const tuesday = sampleReadiness('2026-12-08', '2026-12-06')
    const { fetchPage } = api(
      {
        ok: true,
        data: {
          ...page('c1', {}),
          readiness: monday['go-easier'],
          wellness: sampleWellness(['2026-12-06', '2026-12-07']),
        },
      },
      { ok: true, data: page('c2', {}) },
      {
        ok: true,
        data: {
          ...page('c3', {}),
          readiness: tuesday.ready,
          wellness: sampleWellness(['2026-12-08']),
        },
      }
    )

    await runUpdate({ db, fetchPage, now })
    await runUpdate({ db, fetchPage, now })
    expect(readReadiness(db)?.judgement).toBe('go-easier')
    expect(readWellness(db)).toHaveLength(2)
    await runUpdate({ db, fetchPage, now })

    expect(readReadiness(db)).toMatchObject({
      day: '2026-12-08',
      judgement: 'ready',
    })
    expect(readWellness(db).map(({ day }) => day)).toEqual(['2026-12-08'])
  })
})

const BOUGHT = {
  active: true,
  endsAt: '2026-12-10T07:00:00.000Z',
  kind: 'paid',
  store: 'app store',
  renews: true,
  hadTrial: true,
} as const
const phoneHolding = async (entitlement: Entitlement) => {
  const db = openDatabase()
  const { fetchPage } = api({
    ok: true,
    data: { ...page('c1', {}), entitlement },
  })
  await runUpdate({ db, fetchPage, now })
  return db
}

describe('the subscription on the phone', () => {
  it('has not ended on a phone kept offline past its renewal or a failed payment, until TrainWise says so', async () => {
    const later = new Date('2026-12-12T07:00:00Z')

    expect(readEnded(await phoneHolding(BOUGHT), later)).toBeUndefined()
    const retried = { ...BOUGHT, kind: 'grace period', renews: false } as const
    expect(readEnded(await phoneHolding(retried), later)).toBeUndefined()
    expect(
      readEnded(
        await phoneHolding({ ...BOUGHT, active: false, renews: false }),
        later
      )
    ).toBe('subscription ended')
  })

  it('ends without signal an hour after the end of one that was cancelled, as on the server', async () => {
    const db = await phoneHolding({ ...BOUGHT, renews: false })

    expect(readEnded(db, new Date('2026-12-10T07:59:00Z'))).toBeUndefined()
    const ended = new Date('2026-12-10T08:00:00Z')
    expect(readEnded(db, ended)).toBe('subscription ended')
    // With no plan accepted yet, setting one up goes on.
    expect(planStays(db, ended)).toBe(false)
  })

  it('ends on launch day itself for a beta tester, since no store renews it', async () => {
    const db = await phoneHolding({
      ...BOUGHT,
      kind: 'granted',
      store: null,
      renews: false,
    })

    expect(readEnded(db, new Date('2026-12-10T06:59:00Z'))).toBeUndefined()
    expect(readEnded(db, new Date('2026-12-10T07:00:00Z'))).toBe(
      'free time ended'
    )
  })
})
