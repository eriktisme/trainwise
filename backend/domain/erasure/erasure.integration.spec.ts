import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { connect, type JobsConnection } from '@/domain/db/connection'
import { localJobsUrl } from '@/domain/db/migrate-local'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

import {
  ERASERS,
  eraseRows,
  forgetAccountHistory,
  forgetClosedTickets,
  forgetErasedUsers,
} from '.'

let ownerUrl: string
let jobs: JobsConnection

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    with: [],
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  jobs = await connect(
    localJobsUrl(environment.services.postgres?.address ?? ''),
    { login: 'jobs' }
  )
})

afterAll(async () => {
  await jobs.close()
})

/*
 * Every table in the app's schemas that no eraser names, with why erasing an
 * account may leave it: none of these holds anything about a person once it is done.
 */
const KEPT: Readonly<Record<string, string>> = {
  'athletes.erased_users':
    'remembers for a day that a User was erased, by their Clerk ID alone, so a session still valid cannot make them a new Athlete',
  'coaching.lost_sends':
    'a send to Anthropic whose answer was lost, by its IDs, which name no one once the rest is erased, kept until the hourly sweep deletes the batch it made',
  'console.audit_lines':
    'what operators did in the console, moved to one random ID as the Athlete is erased, so the record stays and names no one',
  'drizzle.__drizzle_migrations': 'the record of applied migrations',
  'providers.revocations':
    'an Intervals.icu token to revoke once it answers, sealed under a random ID, kept until then and for 30 days at most',
  'support.full_hours':
    'an hour in which more support email came than is taken, with nothing about anyone',
  'support.messages':
    'the emails of a support ticket, which the database deletes with their ticket',
  'support.replies':
    'what an operator answered on a support ticket, which the database deletes with its ticket',
  'support.sendings':
    'what became of each of those replies, which the database deletes with its ticket',
  'season_log.subscribers':
    'a waitlist address that confirmed it wants the season log, tied to no account, which leaves when its owner unsubscribes from any season log email',
}

const APP_TABLES = `
  select c.oid::regclass::text as table from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p')
    and n.nspname not in ('pg_catalog', 'information_schema')
    and n.nspname not like 'pg\\_%'
  order by 1
`

// Read from the catalogue, so a table added without an eraser fails here before anyone erases an account that keeps its rows.
describe('erasing an account', () => {
  it('names every table in the app schemas in an eraser, or keeps it for a reason', async () => {
    const tables = await asOwner(ownerUrl, APP_TABLES)
    const erased = new Set(ERASERS.flatMap((eraser) => eraser.tables))

    expect(
      tables
        .map(({ table }) => String(table))
        .filter((table) => !erased.has(table) && !(table in KEPT))
    ).toEqual([])
  })

  it('may delete from every table an eraser names, through a policy of its own', async () => {
    const named = ERASERS.flatMap((eraser) => eraser.tables)

    const refused = await asOwner(
      ownerUrl,
      `select t from unnest($1::text[]) t
       where not has_table_privilege('trainwise_erasure', t, 'DELETE')
          or not exists (
            select 1 from pg_policies p
            where p.schemaname || '.' || p.tablename = t
              and p.cmd in ('DELETE', 'ALL')
              and 'trainwise_erasure' = any (p.roles)
          )`,
      [named]
    )

    expect(refused).toEqual([])
  })
})

describe("deleting an Athlete's rows", () => {
  const athleteOf = async (userId: string) => {
    const athleteId = uuidv7()
    await asOwner(
      ownerUrl,
      'insert into athletes.athletes (id, user_id, created_at) values ($1, $2, now())',
      [athleteId, userId]
    )
    const left = () =>
      asOwner(ownerUrl, 'select id from athletes.athletes where id = $1', [
        athleteId,
      ])
    return { athlete: { athleteId, userId }, left }
  }

  it('blocks no one at RevenueCat while a batch of the Coach is left', async () => {
    const { athlete, left } = await athleteOf('user_with_batch')
    await asOwner(
      ownerUrl,
      `insert into coaching.batches (athlete_id, turn_id, call, attempt, sent_at)
       values ($1, $2, 1, 1, now())`,
      [athlete.athleteId, uuidv7()]
    )
    const blockCustomer = vi.fn(async () => ({ outcome: 'blocked' as const }))

    expect(await eraseRows(jobs, athlete, { blockCustomer })).toBe(
      'batches left'
    )
    expect(blockCustomer).not.toHaveBeenCalled()
    expect(await left()).toHaveLength(1)
  })

  it('blocks no one at RevenueCat for a User the Athlete is not', async () => {
    const { athlete } = await athleteOf('user_of_their_own')
    const blockCustomer = vi.fn(async () => ({ outcome: 'blocked' as const }))

    expect(
      await eraseRows(
        jobs,
        { ...athlete, userId: 'user_someone_else' },
        { blockCustomer }
      )
    ).toBe('not found')
    expect(blockCustomer).not.toHaveBeenCalled()
  })

  it('keeps every row while RevenueCat is unavailable or refuses, so the Athlete can keep their account', async () => {
    const { athlete, left } = await athleteOf('user_kept')

    expect(
      await eraseRows(jobs, athlete, {
        blockCustomer: async () => ({
          outcome: 'unavailable',
          retryAfterSeconds: 30,
        }),
      })
    ).toEqual({ outcome: 'unavailable', retryAfterSeconds: 30 })
    await expect(
      eraseRows(jobs, athlete, {
        blockCustomer: () => Promise.reject(new Error('refused')),
      })
    ).rejects.toThrow('refused')
    expect(await left()).toHaveLength(1)
  })
})

describe("the history of an Athlete's account", () => {
  it('is deleted once it is more than 90 days old', async () => {
    const athleteId = uuidv7()
    await asOwner(
      ownerUrl,
      "insert into athletes.athletes (id, user_id, created_at) values ($1, 'user_with_history', now())",
      [athleteId]
    )
    await asOwner(
      ownerUrl,
      `insert into athletes.account_history (athlete_id, kind, happened_at, recorded_at)
       select $1, 'signed in', at, at from unnest(array[now() - interval '91 days', now() - interval '89 days']) as at`,
      [athleteId]
    )

    expect(await forgetAccountHistory(jobs)).toBe(1)
    expect(
      await asOwner(
        ownerUrl,
        "select recorded_at > now() - interval '90 days' as recent from athletes.account_history"
      )
    ).toEqual([{ recent: true }])
  })
})

describe('a support ticket', () => {
  it('is deleted with its emails 12 months after it was closed, or after its last one when it stayed open with no Athlete', async () => {
    await asOwner(
      ownerUrl,
      `with athlete as (
         insert into athletes.athletes (id, user_id, created_at) values (gen_random_uuid(), 'user_waiting', now()) returning id
       ), ticket as (
         insert into support.tickets (athlete_id, sender, confirmed, automatic, state, last_mail_at, closed_at)
         select case when sender = 'matched' then (select id from athlete) end, sender, true, false, state, last_mail_at, closed_at
         from (values
           ('closed long ago', 'closed', now() - interval '3 years', now() - interval '367 days'),
           ('closed', 'closed', now() - interval '3 years', now() - interval '360 days'),
           ('matched', 'open', now() - interval '3 years', null),
           ('unmatched long ago', 'open', now() - interval '367 days', null),
           ('unmatched', 'open', now() - interval '360 days', null)
         ) as t (sender, state, last_mail_at, closed_at)
         returning number, sender
       )
       insert into support.messages (ticket_number, fingerprint, from_name, confirmed, automatic, subject, body, cut, attachments)
       select number, sender, '', true, false, '', '', false, 0 from ticket`
    )

    expect(await forgetClosedTickets(jobs)).toBe(2)
    expect(
      await asOwner(
        ownerUrl,
        `select sender from support.tickets join support.messages on ticket_number = number order by sender`
      )
    ).toEqual(['closed', 'matched', 'unmatched'].map((sender) => ({ sender })))
  })
})

describe('an erased User', () => {
  it('is forgotten a day after erasing, and remembered until then', async () => {
    await asOwner(
      ownerUrl,
      `insert into athletes.erased_users (user_id, erased_at)
       values ('user_erased_long_ago', now() - interval '2 days'),
              ('user_erased_just_now', now())`
    )

    const forgotten = await forgetErasedUsers(jobs)

    expect(forgotten).toBe(1)
    expect(
      await asOwner(ownerUrl, 'select user_id from athletes.erased_users')
    ).toEqual([{ user_id: 'user_erased_just_now' }])
  })
})
