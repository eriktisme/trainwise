import { Hono } from 'hono'
import { html } from 'hono/html'

import { addFakeActivities } from './activities'
import { addFakeCalendar } from './calendar'
import { addSportSettings } from './sport-settings'
import { addFakeWellness } from './wellness'

// Stands in for Intervals.icu, so nothing local or in a test ever reaches it.
export const FAKE_CLIENT = {
  clientId: 'trainwise-local',
  clientSecret: 'local-only-client-secret',
} as const

export const FAKE_ATHLETE = { id: 'i100001', name: 'Fake Athlete' } as const

const CODE_LIFETIME_MS = 2 * 60 * 1000

interface Grant {
  readonly challenge: string
  readonly redirectUri: string
  readonly scope: string
  readonly expiresAt: number
}

const base64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')

const randomId = () => base64url(crypto.getRandomValues(new Uint8Array(24)))

// A token carries the account and scope it was granted, so it keeps working after the local backend restarts.
interface Holder {
  readonly athleteId: string
  readonly scope: string
}

const tokenFor = (holder: Holder) =>
  `fake-token-${base64url(
    new TextEncoder().encode(JSON.stringify({ ...holder, nonce: randomId() }))
  )}`

const holderIn = (token: string): Holder | undefined => {
  const encoded = /^fake-token-([\w-]+)$/.exec(token)?.[1]
  if (encoded === undefined) return undefined
  try {
    const bytes = Uint8Array.from(
      atob(encoded.replaceAll('-', '+').replaceAll('_', '/')),
      (char) => char.charCodeAt(0)
    )
    const { athleteId, scope } = JSON.parse(
      new TextDecoder().decode(bytes)
    ) as Partial<Holder>
    return typeof athleteId === 'string' && typeof scope === 'string'
      ? { athleteId, scope }
      : undefined
  } catch {
    return undefined
  }
}

const challengeOf = async (verifier: string) =>
  base64url(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
    )
  )

export const fakeIntervals = () => {
  const grants = new Map<string, Grant>()
  // The account the next approval connects, which a test may switch to another.
  let nextAthleteId: string = FAKE_ATHLETE.id
  const issued: string[] = []
  // Kept in memory only: the backend never uses a token again once it is revoked.
  const revoked: string[] = []
  const holderOf = (token: string) =>
    revoked.includes(token) ? undefined : holderIn(token)
  const athleteOf = (token: string) => holderOf(token)?.athleteId
  const app = new Hono()

  app.get('/health', (c) => c.json({ status: 'ok' }))

  app.get('/oauth/authorize', (c) => {
    const query = c.req.query()
    if (
      query.client_id !== FAKE_CLIENT.clientId ||
      query.redirect_uri === undefined ||
      query.state === undefined ||
      query.code_challenge === undefined ||
      query.code_challenge_method !== 'S256'
    )
      return c.text(
        'This request is missing something Intervals.icu needs.',
        400
      )
    const decide = (approve: boolean) =>
      `/oauth/decide?${new URLSearchParams({ ...query, approve: String(approve) }).toString()}`
    return c.html(
      html`<!doctype html>
        <html lang="en">
          <head>
            <meta charset="utf-8" />
            <meta
              name="viewport"
              content="width=device-width, initial-scale=1"
            />
            <title>Intervals.icu (fake)</title>
            <style>
              body {
                font-family: system-ui, sans-serif;
                margin: 0;
                padding: 24px;
                color: #18181b;
              }
              @media (prefers-color-scheme: dark) {
                body {
                  background: #0f0f11;
                  color: #f4f4f5;
                }
              }
              a {
                display: block;
                text-align: center;
                padding: 14px;
                margin-top: 12px;
                border-radius: 12px;
                font-weight: 600;
                text-decoration: none;
              }
              .approve {
                background: #1d4ed8;
                color: #fff;
              }
              .deny {
                border: 1px solid #a1a1aa;
                color: inherit;
              }
            </style>
          </head>
          <body>
            <h1>Intervals.icu (fake)</h1>
            <p>TrainWise is requesting the following permissions:</p>
            <p>${query.scope ?? ''}</p>
            <a class="approve" href="${decide(true)}">Approve</a>
            <a class="deny" href="${decide(false)}">Deny</a>
          </body>
        </html>`
    )
  })

  app.get('/oauth/decide', (c) => {
    const query = c.req.query()
    const back = new URL(query.redirect_uri ?? '')
    if (query.approve !== 'true') {
      back.search = new URLSearchParams({
        error: 'access_denied',
        state: query.state ?? '',
      }).toString()
      return c.redirect(back.toString())
    }
    const code = randomId()
    grants.set(code, {
      challenge: query.code_challenge ?? '',
      redirectUri: query.redirect_uri ?? '',
      scope: query.scope ?? '',
      expiresAt: Date.now() + CODE_LIFETIME_MS,
    })
    back.search = new URLSearchParams({
      code,
      state: query.state ?? '',
    }).toString()
    return c.redirect(back.toString())
  })

  app.post('/api/oauth/token', async (c) => {
    const body = await c.req.parseBody()
    const form = (name: string) =>
      typeof body[name] === 'string' ? body[name] : undefined
    const code = form('code') ?? ''
    const grant = grants.get(code)
    grants.delete(code)
    if (
      form('client_id') !== FAKE_CLIENT.clientId ||
      form('client_secret') !== FAKE_CLIENT.clientSecret
    )
      return c.json({ error: 'invalid_client' }, 401)
    if (
      grant === undefined ||
      grant.expiresAt < Date.now() ||
      (form('redirect_uri') !== undefined &&
        form('redirect_uri') !== grant.redirectUri) ||
      (await challengeOf(form('code_verifier') ?? '')) !== grant.challenge
    )
      return c.json({ error: 'invalid_grant' }, 400)
    const accessToken = tokenFor({
      athleteId: nextAthleteId,
      scope: grant.scope,
    })
    issued.push(accessToken)
    return c.json({
      token_type: 'Bearer',
      access_token: accessToken,
      scope: grant.scope,
      athlete: { ...FAKE_ATHLETE, id: nextAthleteId },
    })
  })

  // Statuses the next revocations answer with, before any is revoked.
  const failingRevocations: number[] = []

  app.delete('/api/v1/disconnect-app', (c) => {
    const failing = failingRevocations.shift()
    if (failing !== undefined)
      return c.json({ error: 'failing' }, failing as 500)
    const token = /^Bearer (\S+)$/.exec(
      c.req.header('Authorization') ?? ''
    )?.[1]
    if (token === undefined || holderOf(token) === undefined)
      return c.json({ error: 'unauthorized' }, 401)
    revoked.push(token)
    return c.json({})
  })

  addSportSettings(app, FAKE_ATHLETE.name, athleteOf)

  // For tests: the next approval connects this Intervals.icu account, as an Athlete signed in to another one would.
  app.post('/_fake/athlete', async (c) => {
    nextAthleteId = (await c.req.json<{ id: string }>()).id
    return c.json({ id: nextAthleteId })
  })

  // For tests: every token handed out and every token revoked, in order.
  app.get('/_fake/tokens', (c) => c.json({ issued, revoked }))

  // For tests: the next `times` revocations fail with `status`, such as 503.
  app.post('/_fake/revocations/fail', async (c) => {
    const { status, times } = await c.req.json<{
      status: number
      times: number
    }>()
    for (let i = 0; i < times; i += 1) failingRevocations.push(status)
    return c.json({ failing: failingRevocations.length })
  })

  addFakeActivities(app, athleteOf)

  addFakeWellness(app, athleteOf)

  addFakeCalendar(app, holderOf)

  /*
   * Sends a webhook as Intervals.icu does, to the app's webhook URL with the
   * secret set on its management page in the body, and answers how the app
   * answered. Each event names the fake Athlete, and gets the time now
   * unless the test gives one, as a repeated delivery keeps its own.
   */
  app.post('/_fake/webhooks/send', async (c) => {
    const { to, secret, events } = await c.req.json<{
      to: string
      secret?: string
      events: {
        type: string
        activityId?: string
        timestamp?: string
        athleteId?: string
      }[]
    }>()
    const body = {
      ...(secret === undefined ? {} : { secret }),
      events: events.map((event) => ({
        athlete_id: event.athleteId ?? FAKE_ATHLETE.id,
        type: event.type,
        timestamp: event.timestamp ?? new Date().toISOString(),
        ...(event.activityId === undefined
          ? {}
          : { activity: { id: event.activityId } }),
      })),
    }
    const response = await fetch(to, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return c.json({ status: response.status, sent: body })
  })

  return app
}
