import type { Hono } from 'hono'

/** The personal API key the local jobs Worker sends to the fake PostHog; never a real PostHog key. */
export const FAKE_POSTHOG_KEY = 'phx_local_only'

/** The project the fake PostHog answers for. */
export const FAKE_POSTHOG_PROJECT = '1'

/** The project API key the local jobs Worker sends events with; never a real PostHog key. */
export const FAKE_POSTHOG_PROJECT_KEY = 'phc_local_only'

/*
 * A stand-in for the two calls the backend makes to PostHog, deleting a
 * person and their events and sending an event, served by the same Worker
 * as the fake Intervals.icu, so a test never reaches a real PostHog project.
 */
export const addFakePostHog = (app: Hono): void => {
  const deleted: { distinctId: string; withEvents: boolean }[] = []
  const failing: number[] = []
  // Every event as it arrived, a repeat included, so a test sees one sent twice.
  const captured: unknown[] = []

  app.post('/i/v0/e/', async (c) => {
    const body = await c.req.json<{ api_key?: string }>()
    if (body.api_key !== FAKE_POSTHOG_PROJECT_KEY)
      return c.json({ detail: 'Invalid project API key.' }, 401)
    captured.push(body)
    return c.json({ status: 'Ok' })
  })

  // For tests: every event sent, in order.
  app.get('/_fake/posthog/events', (c) => c.json({ captured }))

  app.post('/api/projects/:project/persons/bulk_delete/', async (c) => {
    if (
      c.req.header('Authorization') !== `Bearer ${FAKE_POSTHOG_KEY}` ||
      c.req.param('project') !== FAKE_POSTHOG_PROJECT
    )
      return c.json({ detail: 'Invalid personal API key.' }, 401)
    const status = failing.shift()
    if (status !== undefined)
      return c.json({ detail: 'failing' }, status as 503)
    const body = await c.req.json<{
      distinct_ids?: string[]
      delete_events?: boolean
    }>()
    for (const distinctId of body.distinct_ids ?? [])
      deleted.push({ distinctId, withEvents: body.delete_events === true })
    // PostHog queues the deletion, and answers the same for a person it never had.
    return c.body(null, 202)
  })

  // For tests: every person deleted, in order, and whether their events went too.
  app.get('/_fake/posthog/deleted', (c) => c.json({ deleted }))

  // For tests: the next `times` deletions fail with `status`, such as 503.
  app.post('/_fake/posthog/fail', async (c) => {
    const { status, times } = await c.req.json<{
      status: number
      times: number
    }>()
    for (let i = 0; i < times; i += 1) failing.push(status)
    return c.json({ failing: failing.length })
  })
}
