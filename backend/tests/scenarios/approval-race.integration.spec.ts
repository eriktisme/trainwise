import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import type { Command } from '@repo/contracts'
import { Client } from 'pg'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import type { PlanInput } from '@/domain/engine'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { waitForRows } from '@/tests/jobs'
import {
  AVAILABILITY,
  command,
  halfMarathon,
  planInputsSettled,
  seasonPlanVersionsOf,
  sendCommands,
  today,
} from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['intervals', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

const send = (userId: string, commands: readonly Command[]) =>
  sendCommands(environment, clerk, userId, commands)

/**
 * Holds every new Version back until `meanwhile` is done, so an approval
 * sent before it has read the inputs and waits to store what it made from
 * them, as one does when another process commits in between.
 */
const withVersionsHeld = async (meanwhile: () => Promise<void>) => {
  const client = new Client({ connectionString: ownerUrl })
  await client.connect()
  try {
    await client.query('begin')
    await client.query('lock table planning.season_plan_versions in share mode')
    await meanwhile()
    await client.query('commit')
  } finally {
    await client.end()
  }
}

// The backend holding the Athlete's season plan lock, as only their approval does, waits on the table.
const approvalWaitsToStoreAVersion = (userId: string) =>
  waitForRows(
    ownerUrl,
    `select 1 from pg_locks waiting
     join pg_locks held on held.pid = waiting.pid
     join athletes.athletes a on a.user_id = '${userId}'
     where waiting.relation = 'planning.season_plan_versions'::regclass
       and not waiting.granted
       and held.locktype = 'advisory' and held.granted
       and held.classid = 26
       and held.objid::bigint = (hashtext(a.id::text)::bigint & 4294967295)`,
    (rows) => rows.length > 0
  )

describe('a change committed while an approval is under way', () => {
  it('is still drafted, though the approved Version is stored after it', async () => {
    const plan = uuidv7()
    const proposal = uuidv7()
    await send('user_changes_mid_approval', [
      command('setAvailability', AVAILABILITY),
      command('addGoalEvent', halfMarathon()),
      command('draftSeasonPlan', { id: plan, startsOn: today() }),
      command('approveSeasonPlan', { id: plan }),
      command('draftTestProposal', { id: proposal }),
    ])
    await planInputsSettled(ownerUrl, 'user_changes_mid_approval', 2)

    let approving: Promise<Awaited<ReturnType<typeof send>> | Error> | undefined
    await withVersionsHeld(async () => {
      approving = send('user_changes_mid_approval', [
        command('approveProposal', { id: proposal }),
      ]).catch(
        (error: unknown) =>
          new Error('Approving the Proposal failed.', { cause: error })
      )
      await approvalWaitsToStoreAVersion('user_changes_mid_approval')
      await send('user_changes_mid_approval', [
        command('setAvailability', { ...AVAILABILITY, hoursPerWeek: 8 }),
      ])
    })
    const approved = await approving
    if (approved instanceof Error) throw approved
    const [answer] = approved ?? []
    await planInputsSettled(ownerUrl, 'user_changes_mid_approval', 3)
    const versions = await seasonPlanVersionsOf(
      ownerUrl,
      'user_changes_mid_approval'
    )
    const newest = versions.at(-1)?.engine_input as PlanInput | undefined

    expect(answer).toMatchObject({ status: 'accepted' })
    expect(newest?.availability.hoursPerWeek).toBe(8)
  })
})
