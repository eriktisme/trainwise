import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { LOCAL_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { importing } from '@/tests/importing'
import { asOwner, waitForRows } from '@/tests/jobs'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>

// Three pages of 500, with more runs of the last year than measuring gets through while the tests run.
const HISTORY = 1037
// Timing on a busy machine wobbles by less than this; waiting behind measuring cost seconds.
const SLACK_MS = 500

let measured: string
let syncedAlone: number

const measuredOf = async (athleteId: string): Promise<number> => {
  const [row] = await asOwner(
    ownerUrl,
    `select count(*)::int as count from training.activities where athlete_id = $1 and measured_at is not null`,
    [athleteId]
  )
  return Number(row?.count)
}

// From connecting to the Import's last page, as the jobs Worker recorded them.
const importTookMs = async (userId: string): Promise<number> => {
  const { import: progress } = await athletes.updateOf(userId)
  if (progress?.finishedAt == null) throw new Error('The Import is not done.')
  return Date.parse(progress.finishedAt) - Date.parse(progress.startedAt)
}

// From Intervals.icu's webhook about a new run to the run stored for the Athlete.
const syncTookMs = async (activityId: string, athleteId: string) => {
  await athletes.fake('/_fake/activities/upload', { id: activityId })
  const sentAt = performance.now()
  await athletes.fake('/_fake/webhooks/send', {
    to: `${environment.services.api?.url}/providers/intervals/webhook`,
    authorization: LOCAL_WEBHOOK_SECRET,
    events: [{ type: 'ACTIVITY_UPLOADED', activityId }],
  })
  await waitForRows(
    ownerUrl,
    `select 1 from training.activities where provider_activity_id = '${activityId}' and athlete_id = '${athleteId}'`,
    (rows) => rows.length === 1
  )
  return performance.now() - sentAt
}

// One Athlete's run synced while nothing is measured, then another's long history imported, which measuring then works through.
beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: [],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 0 })
  const first = await athletes.connectAs('user_synced_first')
  await athletes.importEnded(first)
  syncedAlone = await syncTookMs('i990001', first.athleteId)
  await athletes.fake('/_fake/history', { count: HISTORY })
  const connection = await athletes.connectAs('user_measured')
  await athletes.importEnded(connection)
  measured = connection.athleteId
  // Measuring has started once its first message is on the queue.
  await waitForRows(
    ownerUrl,
    `select 1 from outbox.messages where athlete_id = '${measured}' and type = 'measure activities' and relayed_at is not null`,
    (rows) => rows.length > 0
  )
})

describe('measuring in the background', () => {
  it("never makes another Athlete's Import take longer", async () => {
    const alone = await importTookMs('user_measured')

    const connection = await athletes.connectAs('user_imports_meanwhile')
    await athletes.importEnded(connection)

    expect(await importTookMs('user_imports_meanwhile')).toBeLessThanOrEqual(
      alone + SLACK_MS
    )
    expect(await measuredOf(measured)).toBeLessThan(HISTORY)
  })

  it('never holds back a new run a webhook names, even for the Athlete being measured', async () => {
    const meanwhile = await syncTookMs('i990002', measured)

    expect(meanwhile).toBeLessThanOrEqual(syncedAlone + SLACK_MS)
    expect(await measuredOf(measured)).toBeLessThan(HISTORY)
  })
})
