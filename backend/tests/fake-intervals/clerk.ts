import type { Hono } from 'hono'

/** The secret the local API sends to the fake Clerk; never a real Clerk key. */
export const FAKE_CLERK_SECRET = 'sk_test_local_only'

export const addFakeClerk = (app: Hono): void => {
  const deleted: string[] = []
  const failing: number[] = []
  const waitlistFailing: number[] = []
  const lookupsFailing: number[] = []
  const users: { id: string; email: string; verified: boolean }[] = []
  let stranger: string | undefined
  const waitlist: {
    id: string
    object: 'waitlist_entry'
    email_address: string
    status: 'pending'
    created_at: number
    updated_at: number
  }[] = []
  const userBody = ({ id, email, verified }: (typeof users)[number]) => ({
    id,
    object: 'user',
    primary_email_address_id: `idn_${id}`,
    email_addresses: [
      {
        id: `idn_${id}`,
        email_address: email,
        verification: { status: verified ? 'verified' : 'unverified' },
      },
    ],
  })

  const join = (email_address: string) => {
    const existing = waitlist.find(
      (entry) => entry.email_address === email_address
    )
    if (existing !== undefined) return existing
    const now = Date.now()
    const entry = {
      id: `wle_fake_${waitlist.length + 1}`,
      object: 'waitlist_entry',
      email_address,
      status: 'pending',
      created_at: now,
      updated_at: now,
    } as const
    waitlist.push(entry)
    return entry
  }

  // Only the exact-email filter, which matches unverified addresses too, so the caller must check.
  app.get('/v1/users', (c) => {
    if (c.req.header('Authorization') !== `Bearer ${FAKE_CLERK_SECRET}`)
      return c.json({ errors: [{ code: 'authentication_invalid' }] }, 401)
    const failed = lookupsFailing.shift()
    if (failed !== undefined)
      return c.json({ errors: [{ code: 'failing' }] }, failed as 500)
    const addresses = c.req.queries('email_address') ?? []
    return c.json(
      users.filter(({ email }) => addresses.includes(email)).map(userBody)
    )
  })

  app.get('/v1/users/:id', (c) => {
    if (c.req.header('Authorization') !== `Bearer ${FAKE_CLERK_SECRET}`)
      return c.json({ errors: [{ code: 'authentication_invalid' }] }, 401)
    const failed = lookupsFailing.shift()
    if (failed !== undefined)
      return c.json({ errors: [{ code: 'failing' }] }, failed as 500)
    const user = users.find(({ id }) => id === c.req.param('id'))
    if (user === undefined) stranger = c.req.param('id')
    return user === undefined
      ? c.json({ errors: [{ code: 'resource_not_found' }] }, 404)
      : c.json(userBody(user))
  })

  // For tests: a User signs up with this address.
  app.post('/_fake/clerk/users', async (c) => {
    users.push(
      await c.req.json<{ id: string; email: string; verified: boolean }>()
    )
    return c.json({ users: users.length })
  })

  // For Maestro's flows: the User the app last asked prices for, whose ID a flow cannot see, joined the waitlist.
  app.post('/_fake/clerk/waitlist/in-app', (c) => {
    if (stranger === undefined)
      return c.json({ message: 'No User asked for the prices yet.' }, 409)
    const email = `${stranger.toLowerCase()}@example.com`
    users.push({ id: stranger, email, verified: true })
    join(email)
    return c.body(null, 204)
  })

  app.post('/_fake/clerk/users/fail', async (c) => {
    const { status } = await c.req.json<{ status: number }>()
    lookupsFailing.push(status)
    return c.json({ failing: lookupsFailing.length })
  })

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
    return c.json(join(email_address))
  })

  // Clerk does not say whether its filter matches part of an address, so this one does, and the caller must check.
  app.get('/v1/waitlist_entries', (c) => {
    if (c.req.header('Authorization') !== `Bearer ${FAKE_CLERK_SECRET}`)
      return c.json({ errors: [{ code: 'authentication_invalid' }] }, 401)
    const query = c.req.query('query') ?? ''
    const data = waitlist.filter(({ email_address }) =>
      email_address.includes(query)
    )
    return c.json({ data, total_count: data.length })
  })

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

  app.post('/_fake/clerk/waitlist/fail', async (c) => {
    const { status, times } = await c.req.json<{
      status: number
      times: number
    }>()
    for (let i = 0; i < times; i += 1) waitlistFailing.push(status)
    return c.json({ failing: waitlistFailing.length })
  })
}
