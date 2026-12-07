import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  type Command,
  CommandAnswers,
  type CommandAnswer,
  type CommandName,
  type CommandPayload,
} from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { ENGINE_VERSION, type PlanInput, planSeason } from '@/domain/engine'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

const command = <N extends CommandName>(
  name: N,
  payload: CommandPayload<N>
): Command => ({
  id: uuidv7(),
  name,
  payload,
  createdAt: new Date().toISOString(),
})

const send = async (
  userId: string,
  commands: readonly Command[]
): Promise<CommandAnswer[]> => {
  const url = environment.services.api?.url
  if (url === undefined) throw new Error('The API is not running.')
  const response = await fetch(`${url}/v1/commands`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ commands }),
  })
  expect(response.status).toBe(200)
  return CommandAnswers.parse(await response.json()).answers
}

const today = () => new Date().toISOString().slice(0, 10)

const settingUp = () => [
  command('setAvailability', {
    hoursPerWeek: 6,
    preferredDays: [
      { day: 'tuesday', times: ['evening'] },
      { day: 'thursday', times: ['evening'] },
      { day: 'sunday', times: ['morning'] },
    ],
    doubleDays: [],
    gymAccess: true,
  }),
  command('addGoalEvent', {
    id: uuidv7(),
    name: 'Autumn half marathon',
    date: new Date(Date.now() + 120 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10),
    sport: 'running',
    distanceMeters: 21_097,
    priority: 'A',
    minimumTarget: { kind: 'finish' },
    stretchTarget: null,
  }),
]

const draft = (id = uuidv7()) =>
  command('draftSeasonPlan', { id, startsOn: today() })

const approve = (id: string) => command('approveSeasonPlan', { id })

const currentOf = async (userId: string): Promise<unknown> => {
  const [row] = await asOwner(
    ownerUrl,
    `select a.version_id from planning.season_plan_approvals a
     join athletes.athletes t on t.id = a.athlete_id
     where t.user_id = $1 order by a.approved_at desc limit 1`,
    [userId]
  )
  return row?.version_id
}

describe('Season Plan Commands', () => {
  it('draft a Season Plan with its engine version and inputs, which replay to the same plan', async () => {
    const id = uuidv7()

    const answers = await send('user_drafts', [...settingUp(), draft(id)])
    const [stored] = await asOwner(
      ownerUrl,
      'select engine_version, engine_input, plan from planning.season_plan_versions where id = $1',
      [id]
    )
    const input = stored?.engine_input as PlanInput

    expect(answers.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
      'accepted',
    ])
    expect(stored?.engine_version).toBe(ENGINE_VERSION)
    expect(input.goalEvents.map(({ name }) => name)).toEqual([
      'Autumn half marathon',
    ])
    expect(input.availability.gymAccess).toBe(true)
    expect(planSeason(input)).toEqual(stored?.plan)
  })

  it('approve the newest Draft, and refuse one made before another was approved', async () => {
    const first = uuidv7()
    const older = uuidv7()
    const newer = uuidv7()

    const answers = await send('user_approves', [
      ...settingUp(),
      draft(first),
      approve(first),
      draft(older),
      draft(newer),
      approve(newer),
      approve(older),
    ])

    expect(answers.slice(2).map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
      'accepted',
      'accepted',
      'accepted',
      'refused',
    ])
    expect(answers.at(-1)).toMatchObject({
      reason: 'season plan moved on',
      message: expect.any(String),
    })
    expect(await currentOf('user_approves')).toBe(newer)
  })

  it('refuse approving a Season Plan another Athlete drafted, as not found', async () => {
    const theirs = uuidv7()
    await send('user_owner', [...settingUp(), draft(theirs)])

    const [answer] = await send('user_other', [approve(theirs)])

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'season plan not found',
    })
    expect(await currentOf('user_owner')).toBeUndefined()
  })
})
