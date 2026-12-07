import { Hono } from 'hono'
import { html } from 'hono/html'

import { addFakeActivities } from './activities'
import { addSportSettings } from './sport-settings'

// Keeps codes and tokens in memory, so nothing local or in a test ever reaches Intervals.icu.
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

const challengeOf = async (verifier: string) =>
  base64url(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
    )
  )

export const fakeIntervals = () => {
  const grants = new Map<string, Grant>()
  const tokens = new Set<string>()
  const issued: string[] = []
  const revoked: string[] = []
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
    const accessToken = `fake-token-${randomId()}`
    tokens.add(accessToken)
    issued.push(accessToken)
    return c.json({
      token_type: 'Bearer',
      access_token: accessToken,
      scope: grant.scope,
      athlete: FAKE_ATHLETE,
    })
  })

  app.delete('/api/v1/disconnect-app', (c) => {
    const token = /^Bearer (\S+)$/.exec(
      c.req.header('Authorization') ?? ''
    )?.[1]
    if (token === undefined || !tokens.delete(token))
      return c.json({ error: 'unauthorized' }, 401)
    revoked.push(token)
    return c.json({})
  })

  addSportSettings(app, FAKE_ATHLETE, (token) => tokens.has(token))

  // For tests: every token handed out and every token revoked, in order.
  app.get('/_fake/tokens', (c) => c.json({ issued, revoked }))

  addFakeActivities(app, FAKE_ATHLETE.id, (token) => tokens.has(token))

  return app
}
