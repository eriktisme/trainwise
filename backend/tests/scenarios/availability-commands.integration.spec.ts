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

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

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

describe('Availability and Interruption Commands', () => {
  it('are accepted through POST /v1/commands and stored', async () => {
    const injury = uuidv7()
    const commands = [
      command('setAvailability', {
        hoursPerWeek: 6,
        preferredDays: [{ day: 'sunday', times: ['morning'] }],
        doubleDays: [],
        gymAccess: false,
      }),
      command('addInterruption', {
        id: injury,
        type: 'injury',
        startsOn: '2026-05-04',
        endsOn: null,
        restriction: 'easy-cycling-only',
      }),
      command('endInterruption', { id: injury, endsOn: '2026-05-20' }),
    ]

    const answers = await send('user_sets_time_off', commands)
    const stored = await asOwner(
      ownerUrl,
      `select a.minutes_per_week, i.ends_on::text, i.restriction::text
       from athletes.interruptions i join athletes.availabilities a using (athlete_id)
       where i.id = $1`,
      [injury]
    )

    expect(answers).toEqual(
      commands.map(({ id }) => ({ id, status: 'accepted' }))
    )
    expect(stored).toEqual([
      {
        minutes_per_week: 360,
        ends_on: '2026-05-20',
        restriction: 'easy-cycling-only',
      },
    ])
  })

  it('are refused with a reason and a message, and store nothing', async () => {
    const holiday = command('addInterruption', {
      id: uuidv7(),
      type: 'holiday',
      startsOn: '2026-07-01',
      endsOn: null,
      restriction: null,
    })

    const answers = await send('user_open_holiday', [holiday])
    const stored = await asOwner(
      ownerUrl,
      'select count(*)::int as count from athletes.interruptions where id = $1',
      [Reflect.get(holiday.payload as object, 'id')]
    )

    expect(answers).toEqual([
      {
        id: holiday.id,
        status: 'refused',
        reason: 'until cleared needs medical type',
        message: expect.any(String),
      },
    ])
    expect(stored).toEqual([{ count: 0 }])
  })
})
