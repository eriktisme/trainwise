import { startTestEnvironment } from '@evandam93/dev-env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  accessEnded,
  addSyntheticAthlete,
  entitlementOf,
  hasAccess,
  signIn,
} from '@/domain/contexts/athletes'
import { connect, type Connection } from '@/domain/db/connection'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

let api: Connection
let ownerUrl: string

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', { with: [] })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  api = await connect(database.workerUrl)
})

afterAll(async () => {
  await api.close()
})

const END = new Date('2026-12-28T12:00:00Z')

/** An Entitlement that ends, or ended, at `END`. */
const hold = (athleteId: string, active: boolean) =>
  asOwner(
    ownerUrl,
    `insert into athletes.entitlements (athlete_id, active, ends_at, kind, renews)
     values ($1, $2, $3, 'paid', $2)`,
    [athleteId, active, END.toISOString()]
  )

const accessAt = (user: string, minutesAfterEnd: number) =>
  api.asUser(user, async (scope) => {
    const athlete = await signIn(scope)
    const now = new Date(END.getTime() + minutesAfterEnd * 60_000)
    return {
      has: await hasAccess(athlete, now),
      told: (await entitlementOf(athlete, now)).active,
      ended: await accessEnded(athlete, now),
    }
  })

const signedIn = (user: string) =>
  api.asUser(user, async (scope) => (await signIn(scope)).athleteId)

const ACCESS = { has: true, told: true, ended: false }
const ENDED = { has: false, told: false, ended: true }

describe('access', () => {
  it('goes on for an hour past its end, while a renewal may be on its way', async () => {
    await hold(await signedIn('user_renewing'), true)

    expect(await accessAt('user_renewing', 59)).toEqual(ACCESS)
    expect(await accessAt('user_renewing', 60)).toEqual(ENDED)
  })

  it('stops at once when RevenueCat says it ended', async () => {
    await hold(await signedIn('user_reported_ended'), false)

    expect(await accessAt('user_reported_ended', 1)).toEqual(ENDED)
  })

  it('is a Synthetic Athlete’s without a subscription, until one that ended is stored', async () => {
    const user = 'user_synthetic_access'
    const athleteId = await api.asUser(user, async (scope) => {
      const added = await addSyntheticAthlete(scope)
      if (added.outcome === 'real athlete') throw new Error('Not synthetic.')
      return added.bound.athleteId
    })

    expect(await accessAt(user, 0)).toEqual(ACCESS)
    await hold(athleteId, false)
    expect(await accessAt(user, 0)).toEqual(ENDED)
  })
})
