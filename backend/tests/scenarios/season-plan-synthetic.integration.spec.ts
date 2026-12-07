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

import { addSyntheticAthlete } from '@/domain/contexts/athletes'
import { connect } from '@/domain/db/connection'
import { recordMessage } from '@/domain/outbox'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let workerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  workerUrl = database.workerUrl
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

const availability = command('setAvailability', {
  hoursPerWeek: 6,
  preferredDays: [
    { day: 'tuesday', times: ['evening'] },
    { day: 'thursday', times: ['evening'] },
    { day: 'sunday', times: ['morning'] },
  ],
  doubleDays: [],
  gymAccess: false,
})

// The jobs Worker has handled every change the Athlete announced, so no Draft is still to come.
const settled = (userId: string, changes: number) =>
  waitForRows(
    ownerUrl,
    `select h.message_id from outbox.handled_messages h
     join outbox.messages m on m.id = h.message_id
     join athletes.athletes a on a.id = m.athlete_id
     where a.user_id = '${userId}' and m.type = 'season plan inputs changed'`,
    (rows) => rows.length === changes
  )

const versionsOf = async (userId: string) =>
  asOwner(
    ownerUrl,
    `select v.id, v.based_on_id, v.engine_input, v.plan from planning.season_plan_versions v
     join athletes.athletes a on a.id = v.athlete_id
     where a.user_id = $1 order by v.drafted_at`,
    [userId]
  )

describe('a Synthetic Athlete', () => {
  it('never gets a Draft from the jobs Worker', async () => {
    const connection = await connect(workerUrl)
    try {
      await connection.asUser('user_synthetic_changes', async (user) => {
        const added = await addSyntheticAthlete(user)
        if (added.outcome !== 'added') throw new Error('Not added.')
        await recordMessage(added.bound, {
          type: 'season plan inputs changed',
          payload: {},
        })
      })
    } finally {
      await connection.close()
    }
    await send('user_synthetic_changes', [availability])

    await runCron(environment, '0 * * * *')
    await settled('user_synthetic_changes', 2)

    expect(await versionsOf('user_synthetic_changes')).toEqual([])
  })
})
