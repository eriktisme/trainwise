import type { Hono } from 'hono'

/** The secret the local API sends to the fake Clerk; never a real Clerk key. */
export const FAKE_CLERK_SECRET = 'sk_test_local_only'

/*
 * A stand-in for the Clerk Backend API calls TrainWise makes: the API deleting
 * a User, and the trainwise.dev site adding an address to the waitlist. Served
 * by the same Worker as the fake Intervals.icu, so a test, a local erasure or
 * a local waitlist form never reaches a real Clerk instance.
 */
export const addFakeClerk = (app: Hono): void => {
  const deleted: string[] = []
  const failing: number[] = []
  const waitlistFailing: number[] = []
  const waitlist: { id: string; email_address: string }[] = []

  app.delete('/v1/users/:id', (c) => {
    if (c.req.header('Authorization') !== `Bearer ${FAKE_CLERK_SECRET}`)
      return c.json({ errors: [{ code: 'authentication_invalid' }] }, 401)
    const status = failing.shift()
    if (status !== undefined)
      return c.json({ errors: [{ code: 'failing' }] }, status as 500)
    const id = c.req.param('id')
    if (deleted.includes(id))
      return c.json({ errors: [{ code: 'resource_not_found' }] }, 404)
    deleted.push(id)
    return c.json({ id, object: 'user', deleted: true })
  })

  // Like Clerk, an address already on the list returns its existing entry.
  app.post('/v1/waitlist_entries', async (c) => {
    if (c.req.header('Authorization') !== `Bearer ${FAKE_CLERK_SECRET}`)
      return c.json({ errors: [{ code: 'authentication_invalid' }] }, 401)
    const failed = waitlistFailing.shift()
    if (failed !== undefined)
      return c.json({ errors: [{ code: 'failing' }] }, failed as 500)
    const { email_address } = await c.req.json<{ email_address?: string }>()
    if (email_address === undefined || !email_address.includes('@'))
      return c.json({ errors: [{ code: 'form_param_format_invalid' }] }, 422)
    const existing = waitlist.find(
      (entry) => entry.email_address === email_address
    )
    if (existing !== undefined) return c.json(existing)
    const entry = { id: `wle_fake_${waitlist.length + 1}`, email_address }
    waitlist.push(entry)
    return c.json(entry)
  })

  // For trying the site's form: every address on the waitlist, in order.
  app.get('/_fake/clerk/waitlist', (c) => c.json({ waitlist }))

  // For tests: every User deleted, in order.
  app.get('/_fake/clerk/deleted', (c) => c.json({ deleted }))

  // For tests: the next `times` deletions fail with `status`, such as 503.
  app.post('/_fake/clerk/fail', async (c) => {
    const { status, times } = await c.req.json<{
      status: number
      times: number
    }>()
    for (let i = 0; i < times; i += 1) failing.push(status)
    return c.json({ failing: failing.length })
  })

  // For trying the site's form: the next `times` waitlist joins fail with `status`, such as 503.
  app.post('/_fake/clerk/waitlist/fail', async (c) => {
    const { status, times } = await c.req.json<{
      status: number
      times: number
    }>()
    for (let i = 0; i < times; i += 1) waitlistFailing.push(status)
    return c.json({ failing: waitlistFailing.length })
  })
}
