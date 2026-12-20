import type { Hono } from 'hono'

/*
 * Better Stack's heartbeat addresses, as the deploy hands them to the jobs
 * Worker, served by the same Worker as the fake Intervals.icu, so a test sees
 * which runs reported they completed without reaching Better Stack.
 */
export const FAKE_HEARTBEATS = {
  hourly: 'fake-hourly',
  nightly: 'fake-nightly',
} as const

export const addFakeBetterStack = (app: Hono): void => {
  const pings: string[] = []

  app.get('/api/v1/heartbeat/:token', (c) => {
    pings.push(c.req.param('token'))
    return c.text('OK')
  })

  // For tests: every heartbeat received, by its token, in order.
  app.get('/_fake/better-stack/pings', (c) => c.json({ pings }))
}
