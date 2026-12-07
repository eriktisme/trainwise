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

import type { PlanInput } from '@/domain/engine'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner, waitForRows } from '@/tests/jobs'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['intervals'],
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

const inDays = (days: number) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

const busy = (id: string, endsInDays: number) => ({
  id,
  type: 'busy' as const,
  startsOn: inDays(7),
  endsOn: inDays(endsInDays),
  restriction: null,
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

// The local wait before a change drafts is 2 seconds; this burst lasts as long, so no single wait covers it.
const BETWEEN_CHANGES_MS = 1000

const pause = () =>
  new Promise((resolve) => setTimeout(resolve, BETWEEN_CHANGES_MS))

describe('a burst of changes', () => {
  it('makes one Draft, from the last of them, even when it lasts longer than the wait', async () => {
    const away = uuidv7()

    await send('user_changes_a_lot', [availability])
    await pause()
    await send('user_changes_a_lot', [
      command('addInterruption', busy(away, 13)),
    ])
    await pause()
    await send('user_changes_a_lot', [
      command('changeInterruption', busy(away, 20)),
    ])
    await settled('user_changes_a_lot', 3)
    const versions = await versionsOf('user_changes_a_lot')

    expect(versions).toHaveLength(1)
    const input = versions[0]?.engine_input as PlanInput | undefined
    expect(input?.interruptions).toEqual([
      expect.objectContaining({ id: away, endsOn: inDays(20) }),
    ])
  })
})
