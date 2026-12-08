import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'

const USER = 'user_switching_accounts'

const clerk = await localClerk()
let environment: TestEnvironment
let athletes: ReturnType<typeof importing>

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: [],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  await migratedDatabase(environment)
  athletes = importing(environment, clerk)
  await athletes.fake('/_fake/history', { count: 3 })
})

describe('connecting another Intervals.icu account', () => {
  it("removes the old account's Activities from the phone, and keeps them when the same account connects again", async () => {
    await athletes.importEnded(await athletes.connectAs(USER))
    const held = await athletes.updateOf(USER)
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
})
