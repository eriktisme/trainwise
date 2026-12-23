import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import type { AuditWhy } from '@repo/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { serviceBinding } from '@/tests/service-binding'
import { migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner } from '@/tests/jobs'
import { laneLogDirectory } from '@/tests/logs'
import { localSentry, type LocalSentry } from '@/tests/sentry'

const OPERATOR = 'owner@example.com'
const WHY: AuditWhy = { reason: 'athlete_asked_by_email' }

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let sentry: LocalSentry
let binding: Awaited<ReturnType<typeof serviceBinding<'Console'>>>

beforeAll(async () => {
  sentry = await localSentry()
  environment = await startTestEnvironment('backend', {
    with: ['api', 'intervals', 'console'],
    settings: {
      clerkJwtKey: clerk.jwtKey,
      clerkIssuer: clerk.issuer,
      sentryDsn: sentry.dsn,
    },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  binding = await serviceBinding('Console')
})

afterAll(async () => {
  await binding.dispose()
  await sentry.close()
})

const fake = async (path: string, body: object): Promise<void> => {
  const response = await fetch(
    `${environment.services.intervals?.url}/_fake/clerk/users${path}`,
    { method: 'POST', body: JSON.stringify(body) }
  )
  expect(response.ok).toBe(true)
}

const signUp = async (id: string, email: string): Promise<string> => {
  await fake('', { id, email, verified: true })
  await importing(environment, clerk).as(id, '/v1/me')
  const [row] = await asOwner(
    ownerUrl,
    'select id from athletes.athletes where user_id = $1',
    [id]
  )
  return String(row?.id)
}

const search = (query: string) => binding.backend.search(OPERATOR, WHY, query)

// Every line since the last call, so each test reads only its own.
let seen = 0
const newLines = async () => {
  const rows = await asOwner(
    ownerUrl,
    'select * from console.audit_lines order by id offset $1',
    [seen]
  )
  seen += rows.length
  return rows
}

describe('searching for an Athlete from the console', () => {
  it('finds the Athlete behind a known email, or their id, and writes one audit line for each search', async () => {
    const athleteId = await signUp('user_wanted', 'wanted@example.com')
    await signUp('user_other', 'other@example.com')

    const byEmail = await search('Wanted@example.com')
    const lines = await newLines()

    expect(byEmail).toMatchObject({
      outcome: 'found',
      athlete: { id: athleteId, synthetic: false },
    })
    expect(lines).toMatchObject([
      {
        operator: OPERATOR,
        action: 'searched',
        reason: WHY.reason,
        athlete_id: athleteId,
      },
    ])
    expect(await search(athleteId)).toEqual(byEmail)
    expect(await newLines()).toHaveLength(1)
  })

  it('finds no one for an unknown email, and writes one audit line that names no one', async () => {
    expect(await search('unknown@example.com')).toEqual({
      outcome: 'not found',
    })
    expect(await newLines()).toMatchObject([
      { action: 'searched', athlete_id: null },
    ])
  })

  it('reports Clerk refusing TrainWise, and keeps the email out of Sentry, the logs and the audit log', async () => {
    const email = 'private@example.com'
    await fake('/fail', { status: 401 })

    expect(await search(email)).toEqual({ outcome: 'unavailable' })

    const { event, raw } = await sentry.nextEvent()
    expect(event.transaction).toBe('console search')
    const log = readFileSync(join(laneLogDirectory(), 'console.log'), 'utf8')
    expect(log).toContain('search refused by Clerk')
    for (const kept of [raw, log, JSON.stringify(await newLines())])
      expect(kept).not.toContain(email)
  })
})
