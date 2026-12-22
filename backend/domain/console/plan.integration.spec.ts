import { startTestEnvironment } from '@evandam93/dev-env'
import { Client } from 'pg'
import { v5 as uuidv5, v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { keepTimeZone, signIn } from '@/domain/contexts/athletes'
import { recordActivities } from '@/domain/contexts/training'
import {
  connect,
  type Connection,
  type ConsoleConnection,
} from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

import { MOST_ROWS } from './bounded'
import { openSeasonPlanTab } from './plan'

// Sunday in UTC, and already Monday 28 December where the Athlete is.
const NOW = new Date('2026-12-27T12:00:00Z')

let ownerUrl: string
let api: Connection
let operators: ConsoleConnection

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  api = await connect(database.workerUrl)
  operators = await connect(database.consoleUrl, { login: 'console' })
})

afterAll(async () => {
  await operators.close()
  await api.close()
})

const signUp = (userId: string): Promise<string> =>
  api.asUser(userId, async (user) => (await signIn(user)).athleteId)

const planOf = async (athleteId: string) => {
  const tab = await openSeasonPlanTab(
    operators,
    'owner@example.com',
    { reason: 'incident' },
    athleteId,
    NOW
  )
  if (tab === null) throw new Error('No Athlete.')
  return tab
}

const at = (hour: number) =>
  `2026-12-20T${String(hour).padStart(2, '0')}:00:00.000Z`

const insert = (
  table: string,
  row: Readonly<Record<string, unknown>>
): Promise<unknown> => {
  const columns = Object.keys(row)
  const places = columns.map((_, index) => `$${index + 1}`)
  return asOwner(
    ownerUrl,
    `insert into planning.${table} (${columns.join(', ')}) values (${places.join(', ')})`,
    Object.values(row)
  )
}

/** Adds one Athlete's Versions and Proposals, each drafted at its own hour. */
const seasonOf = (athleteId: string) => ({
  version: async (
    hour: number,
    basedOn: string | null,
    answer: { approved?: number; declined?: number; id?: string } = {}
  ): Promise<string> => {
    const id = answer.id ?? uuidv7()
    await insert('season_plan_versions', {
      id,
      athlete_id: athleteId,
      based_on_id: basedOn,
      engine_version: `1.${hour}.0`,
      engine_input: '{}',
      plan: '{}',
      drafted_at: at(hour),
    })
    if (answer.approved !== undefined)
      await insert('season_plan_approvals', {
        version_id: id,
        athlete_id: athleteId,
        approved_at: at(answer.approved),
      })
    if (answer.declined !== undefined)
      await insert('season_plan_declines', {
        version_id: id,
        athlete_id: athleteId,
        declined_at: at(answer.declined),
      })
    return id
  },
  proposal: async (
    hour: number,
    against: string,
    answer?: 'approved' | 'declined' | 'withdrawn',
    made: string | null = null,
    reasons = '[]'
  ): Promise<string> => {
    const id = uuidv7()
    await insert('proposals', {
      id,
      athlete_id: athleteId,
      drafted_against_id: against,
      engine_version: '1.0.0',
      engine_input: '{}',
      changes: '[]',
      reasons,
      drafted_at: at(hour),
    })
    if (answer !== undefined)
      await insert('proposal_answers', {
        proposal_id: id,
        athlete_id: athleteId,
        answer,
        version_id: made,
        answered_at: at(hour + 1),
      })
    return id
  },
})

describe('the Season Plan tab', () => {
  it('lists every Version and Proposal, newest first, with what made it and what became of it', async () => {
    const athleteId = await signUp('user_versions')
    const { version, proposal } = seasonOf(athleteId)
    const first = await version(1, null, { approved: 2 })
    await proposal(3, first)
    const changed = await version(5, first, { approved: 5 })
    await proposal(4, first, 'approved', changed)
    await version(6, changed)
    const draft = await version(7, changed)
    // The ID approving a Draft gives the Version that keeps the days already planned.
    const kept = uuidv5(draft, '3d8a6f2e-91c4-4b7a-a5d0-6e2f9c1b8a47')
    await version(8, changed, { id: kept, approved: 8 })
    await proposal(9, kept, 'withdrawn')
    await proposal(11, kept, 'declined')
    await proposal(13, kept)
    await version(14, kept, { declined: 15 })
    await version(16, kept)

    const { versions, proposals } = await planOf(athleteId)

    expect(
      versions.rows.map((each) => [
        each.engineVersion,
        each.madeBy,
        each.standing,
        each.answeredAt,
      ])
    ).toEqual([
      ['1.16.0', 'draft', 'waiting', null],
      ['1.14.0', 'draft', 'declined', at(15)],
      ['1.8.0', 'kept draft', 'current', at(8)],
      ['1.7.0', 'draft', 'kept', at(8)],
      ['1.6.0', 'draft', 'replaced', null],
      ['1.5.0', 'proposal', 'accepted', at(5)],
      ['1.1.0', 'first plan', 'accepted', at(2)],
    ])
    expect(
      proposals.rows.map((each) => [
        each.draftedAt,
        each.standing,
        each.answeredAt,
      ])
    ).toEqual([
      [at(13), 'waiting', null],
      [at(11), 'declined', at(12)],
      // Neither its standing nor a time tells it from one replaced.
      [at(9), 'replaced or withdrawn', null],
      [at(4), 'accepted', at(5)],
      [at(3), 'replaced or withdrawn', null],
    ])
  })

  it('gives no ID of a Proposal or a Version, which can tell what it came from', async () => {
    const athleteId = await signUp('user_ids')
    const { version, proposal } = seasonOf(athleteId)
    const first = await version(1, null, { approved: 1 })
    const eased = await version(3, first, { approved: 3 })
    const easierDay = await proposal(
      2,
      first,
      'approved',
      eased,
      '[{"code": "readiness", "params": {"judgement": "easy-only"}}]'
    )

    const unanswered = await proposal(4, eased)

    const tab = await planOf(athleteId)

    expect(tab.versions.rows.map(({ madeBy }) => madeBy)).toEqual([
      'proposal',
      'first plan',
    ])
    expect(tab.proposals.rows).toHaveLength(2)
    const answer = JSON.stringify(tab)
    expect(
      [first, eased, easierDay, unanswered].filter((id) => answer.includes(id))
    ).toEqual([])
  })

  it('lists the newest of a long history, says more exist, and still knows a plan was accepted', async () => {
    const athleteId = await signUp('user_long')
    const { version, proposal } = seasonOf(athleteId)
    const first = await version(1, null, { approved: 1 })
    for (let drafted = 0; drafted < MOST_ROWS; drafted++) {
      await version(2, first)
      await proposal(2, first)
    }
    const whole = await planOf(athleteId)
    await proposal(3, first, 'declined')
    const cut = await planOf(athleteId)

    expect(whole.versions).toMatchObject({ more: true })
    expect(whole.versions.rows).toHaveLength(MOST_ROWS)
    expect(whole.planAccepted).toBe(true)
    expect(whole.proposals.more).toBe(false)
    expect(cut.proposals.more).toBe(true)
    expect(cut.proposals.rows).toHaveLength(MOST_ROWS)
    expect(cut.proposals.rows[0]?.standing).toBe('declined')
  })

  it('gives up on a query that stalls, so it never holds up an erasure, and leaves no line for a look that showed nothing', async () => {
    const athleteId = await signUp('user_stalled')
    const blocking = new Client({ connectionString: ownerUrl })
    blocking.on('error', () => {})
    await blocking.connect()
    try {
      // Lets go by itself, so a look with no limit answers late and fails the test rather than hanging it.
      await blocking.query("set idle_in_transaction_session_timeout = '3s'")
      await blocking.query('begin')
      await blocking.query(
        'lock table planning.proposals in access exclusive mode'
      )

      await expect(planOf(athleteId)).rejects.toMatchObject({
        cause: { code: '57014' },
      })
    } finally {
      await blocking.end()
    }
    expect(
      await asOwner(
        ownerUrl,
        'select action from console.audit_lines where athlete_id = $1',
        [athleteId]
      )
    ).toEqual([])
  })

  it("counts the Week in the Athlete's time zone, without what they said was not training", async () => {
    const athleteId = await signUp('user_week')
    const load = (startedOn: string, trainingLoad: number) => ({
      id: uuidv7(),
      sport: 'running' as const,
      name: 'Knee still sore',
      startedAt: new Date(`${startedOn}T00:00:00+14:00`),
      startedOn,
      durationSeconds: 1800,
      distanceMeters: null,
      averageHeartRate: null,
      averagePower: null,
      trainingLoad,
    })
    const commute = load('2026-12-28', 7)
    await api.asUser('user_week', async (user) => {
      const athlete = user.forAthlete(athleteId)
      await keepTimeZone(athlete, 'Pacific/Kiritimati')
      await recordActivities(athlete, [
        load('2026-12-27', 100),
        load('2026-12-28', 40),
        commute,
      ])
    })
    await asOwner(
      ownerUrl,
      `insert into training.activity_matches (activity_id, athlete_id, status) values ($1, $2, 'not-training')`,
      [commute.id, athleteId]
    )

    expect((await planOf(athleteId)).week).toEqual({
      startsOn: '2026-12-28',
      endsOn: '2027-01-03',
      timeZone: 'Pacific/Kiritimati',
      doneLoad: 40,
    })
  })

  it('names the Goal Events ahead without the words of the Athlete, and nobody else’s', async () => {
    const athleteId = await signUp('user_goals')
    const other = await signUp('user_other_goals')
    const goal = (whose: string, date: string) => ({
      id: uuidv7(),
      athlete_id: whose,
      name: 'First race after surgery',
      date,
      sport: 'running',
      distance_meters: 21_097,
      priority: 'A',
    })
    const later = goal(athleteId, '2027-05-02')
    const sooner = goal(athleteId, '2027-03-07')
    for (const each of [
      later,
      sooner,
      goal(athleteId, '2026-12-01'),
      goal(other, '2027-04-04'),
    ])
      await insert('goal_events', each)

    const shown = (each: typeof later) => ({
      id: each.id,
      date: each.date,
      sport: 'running',
      distanceMeters: 21_097,
      priority: 'A',
    })
    const tab = await planOf(athleteId)

    expect(tab.goalEvents).toEqual([shown(sooner), shown(later)])
    expect(tab.versions).toEqual({ rows: [], more: false })
    expect(
      await asOwner(
        ownerUrl,
        'select action from console.audit_lines where athlete_id = $1',
        [athleteId]
      )
    ).toEqual([{ action: 'opened_plan_tab' }])
  })
})
