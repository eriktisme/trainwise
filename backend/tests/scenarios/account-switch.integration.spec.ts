import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner } from '@/tests/jobs'

const USER = 'user_switching_accounts'

const clerk = await localClerk()
let environment: TestEnvironment
let athletes: ReturnType<typeof importing>
let ownerUrl: string

// As a Worker on older code stored them, before an Activity kept which account sent it.
const storedBeforeAccounts = (athleteId: string) =>
  asOwner(
    ownerUrl,
    'update training.activities set provider_account = null where athlete_id = $1',
    [athleteId]
  )

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 3 })
})

describe('connecting another Intervals.icu account', () => {
  it("removes the old account's Activities from the phone, and keeps them when the same account connects again", async () => {
    const first = await athletes.connectAs(USER)
    await athletes.importEnded(first)
    const held = await athletes.updateOf(USER)
    await storedBeforeAccounts(first.athleteId)
    await athletes.importEnded(await athletes.connectAs(USER))
    const sameAccount = await athletes.updateAfter(USER, held.cursor)

    await athletes.fake('/_fake/athlete', { id: 'i200002' })
    await athletes.importEnded(await athletes.connectAs(USER))
    const otherAccount = await athletes.updateAfter(USER, sameAccount.cursor)

    expect(held.activities.changed).toHaveLength(3)
    expect(sameAccount.activities.removed).toEqual([])
    expect(otherAccount.activities.removed.toSorted()).toEqual(
      held.activities.changed.map((activity) => activity.id).toSorted()
    )
    expect(otherAccount.activities.changed).toHaveLength(3)
  })

  it("removes the old account's Activities from the phone after a disconnect, and keeps them when the same account connects again", async () => {
    const user = 'user_disconnecting_between_accounts'
    const disconnect = () =>
      athletes.as(user, '/v1/providers/intervals', { method: 'DELETE' })
    await athletes.fake('/_fake/athlete', { id: 'i300003' })
    const first = await athletes.connectAs(user)
    await athletes.importEnded(first)
    const held = await athletes.updateOf(user)
    await storedBeforeAccounts(first.athleteId)
    await disconnect()
    await athletes.importEnded(await athletes.connectAs(user))
    const sameAccount = await athletes.updateAfter(user, held.cursor)
    await disconnect()

    await athletes.fake('/_fake/athlete', { id: 'i400004' })
    await athletes.fake('/_fake/history', { count: 2, newestId: 800_000 })
    await athletes.importEnded(await athletes.connectAs(user))
    const otherAccount = await athletes.updateAfter(user, sameAccount.cursor)

    expect(held.activities.changed).toHaveLength(3)
    expect(sameAccount.activities.removed).toEqual([])
    expect(otherAccount.activities.removed.toSorted()).toEqual(
      held.activities.changed.map((activity) => activity.id).toSorted()
    )
    expect(otherAccount.activities.changed).toHaveLength(2)
  })
})
