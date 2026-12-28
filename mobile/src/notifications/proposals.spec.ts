import {
  type CoachSettings,
  DEFAULT_COACH_SETTINGS,
  type Insight,
  type Proposal,
  type ThresholdProposal,
  type WeeklyReview,
} from '@repo/contracts'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { describe, expect, it } from 'vitest'

import { saveCommand, sendWaiting } from '@/outbox/outbox'
import { type PhoneDatabase, runUpdate } from '@/update/update'

import { tellOfInsights } from './insights'
import type { AppPlace, Notice, Permission } from './notice'
import { tellOfProposals } from './proposals'
import { tellOfWeeklyReview } from './weekly-review'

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
  coachSettings: CoachSettings | null = null,
  insights: Insight[] = []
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
        insights,
        cursor: `cursor-${(pages += 1)}`,
        hasMore: false,
      },
    }),
  })

// A phone whose place and permission the spec sets, which records what it was asked to do.
const phone = (place: AppPlace, permission: Permission) => {
  const posted: Notice[] = []
  const held: (Date | null)[] = []
  const dismissed: string[] = []
  const state = { place, permission, asked: 0 }
  const notifier = {
    place: () => state.place,
    permission: async () => state.permission,
    ask: () => {
      state.asked += 1
    },
    post: async (notice: Notice, at: Date | null) => {
      posted.push(notice)
      held.push(at)
      return `notification-${notice.id}`
    },
    dismiss: async (notificationId: string) => {
      dismissed.push(notificationId)
    },
    remind: async () => {},
    remindOfTrial: async () => {},
    silence: async () => {},
  }
  return { state, posted, held, dismissed, notifier }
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

const winInsight = (id: string, notifies: boolean): Insight => ({
  id,
  kind: notifies ? 'threshold-up' : 'milestone-reached',
  reason: notifies
    ? {
        code: 'threshold-raised',
        params: {
          sport: 'cycling',
          measure: 'power',
          from: 250,
          to: 262,
          on: '2026-12-08',
        },
      }
    : {
        code: 'longest-session-done',
        params: { sport: 'running', minutes: 150, on: '2026-12-07' },
      },
  suggests: null,
  raisedOn: '2026-12-08',
  win: true,
  notifies,
})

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

  it('never notifies while the Athlete turned Proposals off', async () => {
    const db = openDatabase()
    const { posted, notifier } = phone('background', 'granted')
    const off = { ...DEFAULT_COACH_SETTINGS, notifyProposals: false }
    await update(db, [plan('p-1')], [], off)

    await tellOfProposals(db, notifier, NOW)

    expect(posted).toEqual([])
  })

  it('schedules a Proposal that arrives in quiet hours for when they end, once', async () => {
    const db = openDatabase()
    const { posted, held, notifier } = phone('background', 'granted')
    await update(db, [plan('p-1')], [], {
      ...DEFAULT_COACH_SETTINGS,
      quietFrom: '22:00',
      quietUntil: '07:00',
    })

    await tellOfProposals(db, notifier, new Date(2026, 11, 9, 23, 30))
    await tellOfProposals(db, notifier, new Date(2026, 11, 10, 7, 5))

    expect(urls(posted)).toEqual(['/proposal/p-1'])
    expect(held).toEqual([new Date(2026, 11, 10, 7, 0)])
  })
})

const insight = (
  id: string,
  suggests: Insight['suggests'] = null
): Insight => ({
  id,
  kind: 'fatigue-rising',
  reason: {
    code: 'fatigue-rose-weekly',
    params: { weeks: 4, from: 41, to: 58, through: '2026-12-06' },
  },
  suggests,
  raisedOn: '2026-12-08',
  win: false,
  notifies: true,
})

describe('telling the Athlete of an Insight', () => {
  it('tells one with its Proposal in its own words, once, and one standing alone by its own Notification', async () => {
    const db = openDatabase()
    const { posted, notifier } = phone('background', 'granted')
    await update(db, [], [threshold('t-1')], null, [
      insight('i-1', { kind: 'threshold-proposal', id: 't-1' }),
      insight('i-2'),
    ])

    for (const _ of [1, 2]) {
      await tellOfProposals(db, notifier, NOW)
      await tellOfInsights(db, notifier, NOW)
    }

    expect(urls(posted)).toEqual(['/threshold-proposal/t-1', '/insight/i-2'])
    expect(posted[0]?.body).toContain('Fatigue has risen 4 weeks in a row')
  })

  it('never tells of one once the Proposal it suggests is answered', async () => {
    const db = openDatabase()
    const { posted, notifier } = phone('background', 'granted')
    const riding = [insight('i-1', { kind: 'threshold-proposal', id: 't-1' })]
    await update(db, [], [threshold('t-1')], null, riding)
    await tellOfInsights(db, notifier, NOW)
    await update(db, [], [], null, riding)
    await tellOfInsights(db, notifier, NOW)

    expect(posted).toEqual([])
  })

  it('tells of a big Win, opening its sheet, and never of a small one, which waits for the Weekly Review', async () => {
    const db = openDatabase()
    const { posted, notifier } = phone('background', 'granted')
    await update(db, [], [], null, [
      winInsight('big', true),
      winInsight('small', false),
    ])

    await tellOfInsights(db, notifier, NOW)

    expect(urls(posted)).toEqual(['/insight/big'])
  })
})

const review = (id: string): WeeklyReview => ({
  id,
  weekOf: '2026-11-30',
  kept: true,
  plannedLoad: 455,
  doneLoad: 412,
  phase: null,
  wins: [],
  forecasts: [],
  ahead: {
    weekOf: '2026-12-07',
    workoutIds: [],
    hardestDay: null,
    proposalIds: [],
  },
})

const reviewed = (
  db: PhoneDatabase,
  weeklyReview: WeeklyReview | null,
  coachSettings: CoachSettings | null = null
) =>
  runUpdate({
    db,
    fetchPage: async () => ({
      ok: true,
      data: {
        activities: { changed: [], removed: [] },
        coachSettings,
        weeklyReview,
        cursor: `cursor-${(pages += 1)}`,
        hasMore: false,
      },
    }),
  })

describe('telling the Athlete of the Weekly Review', () => {
  it('tells of each review once, after quiet hours, opening it', async () => {
    const db = openDatabase()
    const { posted, held, notifier } = phone('background', 'granted')
    await reviewed(db, review('w-1'))
    // Made at 04:00 on Monday, inside the default quiet hours.
    await tellOfWeeklyReview(db, notifier, new Date(2026, 11, 7, 4, 10))
    await tellOfWeeklyReview(db, notifier, new Date(2026, 11, 7, 9, 0))

    expect(urls(posted)).toEqual(['/weekly-review'])
    expect(held).toEqual([new Date(2026, 11, 7, 7, 0)])
  })

  it('never tells with its switch off, nor of a review from before this week', async () => {
    const db = openDatabase()
    const { posted, notifier } = phone('background', 'granted')
    await reviewed(db, review('w-1'), {
      ...DEFAULT_COACH_SETTINGS,
      notifyWeeklyReview: false,
    })
    await tellOfWeeklyReview(db, notifier, NOW)
    await reviewed(db, review('w-2'), DEFAULT_COACH_SETTINGS)
    await tellOfWeeklyReview(db, notifier, new Date(2026, 11, 14, 9, 0))

    expect(posted).toEqual([])
  })
})
