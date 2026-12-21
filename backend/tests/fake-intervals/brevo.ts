import type { Hono } from 'hono'

/** The API key the local API sends to the fake Brevo; never a real Brevo key. */
export const FAKE_BREVO_KEY = 'xkeysib-local-only'

/** The season log's list at the fake Brevo. */
export const FAKE_BREVO_LIST = '7'

// Like Brevo's POST /v3/contacts with updateEnabled: an address it has is updated, never added twice.
export const addFakeBrevo = (app: Hono): void => {
  const failing: number[] = []
  const contacts: {
    email: string
    listIds: number[]
    emailBlacklisted: boolean
  }[] = []

  app.post('/v3/contacts', async (c) => {
    if (c.req.header('api-key') !== FAKE_BREVO_KEY)
      return c.json({ code: 'unauthorized', message: 'Key not found' }, 401)
    const failed = failing.shift()
    if (failed !== undefined)
      return c.json({ code: 'failing', message: 'Failing' }, failed as 500)
    const sent = await c.req.json<{
      email?: string
      listIds?: number[]
      emailBlacklisted?: boolean
    }>()
    if (sent.email === undefined || !sent.email.includes('@'))
      return c.json(
        { code: 'invalid_parameter', message: 'Invalid email' },
        400
      )
    const contact = {
      email: sent.email,
      listIds: sent.listIds ?? [],
      emailBlacklisted: sent.emailBlacklisted ?? false,
    }
    const at = contacts.findIndex(({ email }) => email === sent.email)
    if (at !== -1) {
      contacts[at] = contact
      return c.body(null, 204)
    }
    contacts.push(contact)
    return c.json({ id: contacts.length }, 201)
  })

  // For tests: every contact the fake holds.
  app.get('/_fake/brevo/contacts', (c) => c.json({ contacts }))

  // For tests: the next `times` contacts fail with `status`, such as 503.
  app.post('/_fake/brevo/fail', async (c) => {
    const { status, times } = await c.req.json<{
      status: number
      times: number
    }>()
    for (let i = 0; i < times; i += 1) failing.push(status)
    return c.json({ failing: failing.length })
  })
}
