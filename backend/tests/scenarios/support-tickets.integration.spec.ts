import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import type { Ticket } from '@repo/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { type LocalDatabase, migratedDatabase } from '@/tests/database'
import { importing } from '@/tests/importing'
import { asOwner } from '@/tests/jobs'
import { localSentry } from '@/tests/sentry'
import { serviceBinding } from '@/tests/service-binding'

const OPERATOR = 'owner@example.com'

const clerk = await localClerk()
const sentry = await localSentry()
let environment: TestEnvironment
let database: LocalDatabase
let athletes: ReturnType<typeof importing>
let binding: Awaited<ReturnType<typeof serviceBinding<'Console'>>>

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals', 'console', 'support'],
    settings: {
      clerkJwtKey: clerk.jwtKey,
      clerkIssuer: clerk.issuer,
      sentryDsn: sentry.dsn,
    },
  })
  database = await migratedDatabase(environment)
  athletes = importing(environment, clerk)
  binding = await serviceBinding('Console')
})

afterAll(async () => {
  await binding.dispose()
  await sentry.close()
})

const owner = (query: string, values: unknown[] = []) =>
  asOwner(database.ownerUrl, query, values)

const fakeClerk = (path: string, body: object) =>
  fetch(`${environment.services.intervals?.url}/_fake/clerk/users${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
  })

const signUp = async (id: string): Promise<string> => {
  await fakeClerk('', { id, email: `${id}@example.com`, verified: true })
  await athletes.as(id, '/v1/me')
  const [row] = await owner(
    'select id from athletes.athletes where user_id = $1',
    [id]
  )
  return String(row?.id)
}

let sent = 0

/** Delivers one email to the support Worker, as Cloudflare does, and answers whether it took it. */
const deliver = async (
  from: string,
  {
    text = 'My plan is gone.',
    id = `mail-${(sent += 1)}@example.com`,
    headers = [],
    confirmed = true,
  }: {
    readonly text?: string
    readonly id?: string
    readonly headers?: readonly string[]
    readonly confirmed?: boolean
  } = {}
): Promise<boolean> => {
  const response = await fetch(
    `${environment.services.support?.url}/cdn-cgi/local/email?${new URLSearchParams({ from, to: 'support@trainwise.dev' }).toString()}`,
    {
      method: 'POST',
      body: [
        `Authentication-Results: mx.cloudflare.net; dmarc=${confirmed ? 'pass' : 'none'}`,
        `From: Someone <${from}>`,
        'To: support@trainwise.dev',
        'Subject: Help',
        `Message-ID: <${id}>`,
        ...headers,
        '',
        text,
      ].join('\r\n'),
    }
  )
  await response.text()
  return response.ok
}

const answering = (id: string) => [`In-Reply-To: <${id}>`]

const ticketsOf = (sender: string) =>
  owner(
    'select number, athlete_id, state from support.tickets where sender = $1 order by number',
    [sender]
  )

const only = async (sender: string): Promise<Ticket> => {
  const rows = await ticketsOf(sender)
  expect(rows).toHaveLength(1)
  const ticket = await binding.backend.ticket(OPERATOR, Number(rows[0]?.number))
  if (ticket === null) throw new Error('The ticket is not there.')
  return ticket
}

describe('an email to support', () => {
  it('becomes a ticket matched to its Athlete, read under an audit line and listed without a word of it', async () => {
    const athleteId = await signUp('writer')
    expect(await deliver('Writer@Example.com')).toBe(true)

    const listed = await binding.backend.tickets(OPERATOR, { state: 'open' })
    const lines = () =>
      owner(
        'select operator, action, athlete_id, reason, ticket_number from console.audit_lines where athlete_id = $1',
        [athleteId]
      )
    expect(listed.tickets).toMatchObject([{ matched: true, state: 'open' }])
    expect(JSON.stringify(listed)).not.toMatch(/writer|plan|Help/i)
    expect(await lines()).toEqual([])

    const ticket = await only('writer@example.com')
    expect(ticket).toMatchObject({
      athleteId,
      messages: [
        { body: 'My plan is gone.', subject: 'Help', confirmed: true },
      ],
    })
    expect(await lines()).toEqual([
      {
        operator: OPERATOR,
        action: 'opened_ticket',
        athlete_id: athleteId,
        reason: 'answering_ticket',
        ticket_number: ticket.number,
      },
    ])
  })

  it('is kept once however often it is delivered, from a stranger too, whose ticket finds its Athlete once they sign up', async () => {
    const twice = { id: 'twice@example.com' }
    expect(await deliver('later@example.com', twice)).toBe(true)
    expect(await deliver('later@example.com', twice)).toBe(true)
    expect(await only('later@example.com')).toMatchObject({
      athleteId: null,
      messages: [{}],
    })

    const athleteId = await signUp('later')
    await fetch(
      `${environment.services.support?.url}/cdn-cgi/local/scheduled?cron=${encodeURIComponent('0 3 * * *')}`
    )
    expect((await only('later@example.com')).athleteId).toBe(athleteId)
  })

  it('joins the ticket it answers and opens it again, but not for an automatic reply', async () => {
    await deliver('again@example.com', { id: 'first@example.com' })
    const { number } = await only('again@example.com')
    const close = () => binding.backend.moveTicket(OPERATOR, number, 'closed')
    expect(await close()).toBe('closed')
    expect(await close()).toBe('closed')

    await deliver('again@example.com', {
      headers: [
        ...answering('first@example.com'),
        'Auto-Submitted: auto-replied',
      ],
    })
    expect((await only('again@example.com')).state).toBe('closed')
    await deliver('again@example.com', {
      headers: answering('first@example.com'),
    })

    const ticket = await only('again@example.com')
    expect(ticket.state).toBe('open')
    expect(ticket.messages).toHaveLength(3)
  })

  it("never joins another sender's ticket, nor one confirmed when it is not itself", async () => {
    await deliver('victim@example.com', { id: 'victim@example.com' })

    await deliver('stranger@example.com', {
      headers: answering('victim@example.com'),
    })
    await deliver('victim@example.com', {
      headers: answering('victim@example.com'),
      confirmed: false,
    })

    const [first] = await ticketsOf('victim@example.com')
    const ticket = await binding.backend.ticket(OPERATOR, Number(first?.number))
    expect(ticket?.messages).toHaveLength(1)
    expect(await ticketsOf('stranger@example.com')).toHaveLength(1)
  })

  it('is stored unmatched while Clerk does not answer', async () => {
    await signUp('unlucky')
    await fakeClerk('/fail', { status: 503 })

    expect(await deliver('unlucky@example.com')).toBe(true)
    expect(await only('unlucky@example.com')).toMatchObject({ athleteId: null })
  })

  it('is put off, never dropped, when it cannot be stored', async () => {
    await owner(
      'revoke insert (body) on support.messages from trainwise_support'
    )
    const refused = await deliver('storm@example.com', {
      text: 'Private words',
    })
    const { event, raw } = await sentry.nextEvent()
    await owner('grant insert (body) on support.messages to trainwise_support')
    expect(refused).toBe(false)
    expect(event.transaction).toBe('support storing mail')
    expect(raw).not.toMatch(/Private words|storm@/)
    expect(await ticketsOf('storm@example.com')).toEqual([])
  })

  /** Fills the last hour with emails in one sender's ticket. */
  const fill = (sender: string, count: number, confirmed: boolean) =>
    owner(
      `insert into support.messages (ticket_number, fingerprint, from_name, confirmed, automatic, subject, body, cut, attachments)
       select number, sender || $3::boolean || n, '', $3::boolean, false, '', '', false, 0
       from support.tickets, generate_series(1, $2) n where sender = $1 and confirmed = $3`,
      [sender, count, confirmed]
    )

  it('is put off past 20 an hour from one address, counting confirmed and unconfirmed ones apart', async () => {
    await deliver('often@example.com', { confirmed: false })
    await fill('often@example.com', 19, false)
    const unconfirmed = () => deliver('often@example.com', { confirmed: false })

    expect(await unconfirmed()).toBe(false)
    expect(await deliver('often@example.com')).toBe(true)
    await fill('often@example.com', 19, true)
    expect(await deliver('often@example.com')).toBe(false)
  })

  it('comes in from an Athlete or a known sender however much others send, which is reported once', async () => {
    await signUp('runner')
    await deliver('known@example.com')
    await deliver('flood@example.com')
    await fill('flood@example.com', 300, true)

    expect(await deliver('stranger1@example.com')).toBe(false)
    expect(await deliver('stranger2@example.com')).toBe(false)
    expect(await deliver('runner@example.com')).toBe(true)
    expect(await deliver('known@example.com')).toBe(true)

    const { event, raw } = await sentry.nextEvent()
    expect(event.exception?.values?.[0]?.type).toBe('SupportMailFull')
    expect(raw).not.toContain('@example.com')
    await expect(sentry.nextEvent(300)).rejects.toThrow('no event')
    await owner('delete from support.tickets where sender = $1', [
      'flood@example.com',
    ])
  })
})

describe('erasing an Athlete', () => {
  it('takes every ticket of theirs, also one no Athlete was found for, and no one else’s', async () => {
    const athleteId = await signUp('leaver')
    await fakeClerk('/fail', { status: 503 })
    await deliver('leaver@example.com', { text: 'Unmatched' })
    await deliver('leaver@example.com', { text: 'Matched' })
    await deliver('stayer@example.com')
    const before = await ticketsOf('leaver@example.com')
    await binding.backend.ticket(OPERATOR, Number(before[1]?.number))

    const erased = await athletes.as('leaver', '/v1/me', { method: 'DELETE' })

    expect(before.map((ticket) => ticket.athlete_id)).toEqual([null, athleteId])
    expect(erased.status).toBe(200)
    expect(await ticketsOf('leaver@example.com')).toEqual([])
    expect(
      await owner('select 1 from support.messages where from_address = $1', [
        'leaver@example.com',
      ])
    ).toEqual([])
    expect(await ticketsOf('stayer@example.com')).toHaveLength(1)
    expect(
      await owner('select 1 from console.audit_lines where athlete_id = $1', [
        athleteId,
      ])
    ).toEqual([])
  })
})
