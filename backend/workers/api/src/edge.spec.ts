import { describe, expect, it } from 'vitest'

import { app } from './app'
import { isServed, SIGNED_OUT_REQUEST, UNSERVED_PATH } from './edge'

// A request path the route would answer, with each parameter and wildcard filled in.
const pathFor = (route: string): string =>
  route.replace(/:[^/]+/g, 'x').replace(/\*/g, 'x')

describe('the edge allowlist', () => {
  it('lets through every route the API registers', () => {
    const blocked = app.routes
      .map(({ method, path }) => ({ method, path: pathFor(path) }))
      .filter(({ path }) => !isServed(path))

    expect(blocked).toEqual([])
  })

  // Cloudflare reads these, so a change to how they are built shows up here in review.
  it('builds the rules Cloudflare reads from the same lists', () => {
    expect(UNSERVED_PATH).toBe(
      'http.host eq "api.trainwise.dev" and not (http.request.uri.path in {"/health" "/providers/intervals/return" "/providers/hevy/callback"} or http.request.uri.path in {"/providers/intervals/webhook" "/providers/hevy/webhook" "/webhooks/clerk" "/webhooks/brevo" "/webhooks/revenuecat"} or starts_with(http.request.uri.path, "/v1/"))'
    )
    expect(SIGNED_OUT_REQUEST).toBe(
      'http.request.uri.path in {"/health" "/providers/intervals/return" "/providers/hevy/callback" "/waitlist"}'
    )
  })
})
