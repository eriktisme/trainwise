import type { Hono } from 'hono'

/** The secret the local API sends to the fake Clerk; never a real Clerk key. */
export const FAKE_CLERK_SECRET = 'sk_test_local_only'

/*
 * A stand-in for the one Clerk Backend API call the API makes, deleting a
 * User, served by the same Worker as the fake Intervals.icu, so a test or a
 * local erasure never deletes a User from a real Clerk instance.
 */
export const addFakeClerk = (app: Hono): void => {
  const deleted: string[] = []
  const failing: number[] = []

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
}
