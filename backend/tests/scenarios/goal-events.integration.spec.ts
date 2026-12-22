import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  type AddGoalEvent,
  type Command,
  type CommandAnswer,
  CommandAnswers,
  UpdatePage,
} from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import { inDays } from '@/tests/season-plans'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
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

const updateOf = async (userId: string): Promise<UpdatePage> => {
  const url = environment.services.api?.url
  if (url === undefined) throw new Error('The API is not running.')
  const response = await fetch(`${url}/v1/updates`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
  })
  expect(response.status).toBe(200)
  return UpdatePage.parse(await response.json())
}

const command = (name: string, payload: unknown): Command => ({
  id: uuidv7(),
  name,
  payload,
  createdAt: new Date().toISOString(),
})

const marathon = (): AddGoalEvent => ({
  id: uuidv7(),
  name: 'Autumn marathon',
  date: inDays(120),
  sport: 'running',
  distanceMeters: 42_195,
  priority: 'A',
  minimumTarget: { kind: 'finish' },
  stretchTarget: { kind: 'time', seconds: 14_400 },
})

// Only the owner reads the table without a session.
const stored = (id: string) =>
  asOwner(
    ownerUrl,
    'select name, priority from planning.goal_events where id = $1',
    [id]
  )

describe('the Goal Event Commands', () => {
  it('add, change and remove a Goal Event, which keeps none of its details, even when every Command arrives again', async () => {
    const event = marathon()
    const commands = [
      command('addGoalEvent', event),
      command('changeGoalEvent', { ...event, priority: 'B' }),
    ]
    const remove = command('removeGoalEvent', { id: event.id })

    const answers = await send('user_goal_events', commands)
    const changed = await stored(event.id)
    const removal = await send('user_goal_events', [remove])
    const removed = await stored(event.id)
    const repeated = await send('user_goal_events', [...commands, remove])

    expect(answers.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
    ])
    expect(changed).toEqual([{ name: 'Autumn marathon', priority: 'B' }])
    expect(removal.map(({ status }) => status)).toEqual(['accepted'])
    expect(removed).toEqual([])
    expect(repeated.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
      'accepted',
    ])
    expect(await stored(event.id)).toEqual([])
  })

  it('refuse a Goal Event dated in the past, and store nothing', async () => {
    const event = { ...marathon(), date: '2001-04-01' }

    const [answer] = await send('user_goal_events', [
      command('addGoalEvent', event),
    ])

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'goal event in the past',
    })
    expect(await stored(event.id)).toEqual([])
  })

  it('refuse a Goal Event ID another athlete has taken, and store nothing for the second', async () => {
    const event = marathon()
    await send('user_goal_events', [command('addGoalEvent', event)])

    const [answer] = await send('user_goal_events_second', [
      command('addGoalEvent', { ...event, name: 'Taken' }),
    ])

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'already exists',
    })
    expect(await stored(event.id)).toEqual([
      { name: 'Autumn marathon', priority: 'A' },
    ])
  })

  it("come back to a fresh phone in an Update, without the removed ones, and never to another Athlete's", async () => {
    const kept = marathon()
    const dropped = {
      ...marathon(),
      name: 'Spring half',
      priority: 'C',
    } as const
    await send('user_goal_events_update', [
      command('addGoalEvent', kept),
      command('addGoalEvent', dropped),
      command('removeGoalEvent', { id: dropped.id }),
    ])

    const update = await updateOf('user_goal_events_update')
    const someoneElse = await updateOf('user_goal_events_update_other')

    expect(update.goalEvents).toEqual([
      { ...kept, climbingMeters: null, courseType: null },
    ])
    expect(someoneElse.goalEvents).toEqual([])
  })
})
