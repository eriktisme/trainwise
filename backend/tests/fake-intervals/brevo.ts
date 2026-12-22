import type { Hono } from 'hono'

/** The API key the local API sends to the fake Brevo; never a real Brevo key. */
export const FAKE_BREVO_KEY = 'xkeysib-local-only'

/** The season log's list at the fake Brevo. */
export const FAKE_BREVO_LIST = '7'

/** The fake Brevo's double opt-in template. */
export const FAKE_BREVO_DOI_TEMPLATE = '12'

/*
 * Like Brevo's POST /v3/contacts/doubleOptinConfirmation: it records the
 * confirmation email it would send, and adds no one to a list, since only
 * following the link in that email does.
 */
export const addFakeBrevo = (app: Hono): void => {
  const failing: number[] = []
  const confirmations: {
    email: string
    includeListIds: number[]
    templateId: number
    redirectionUrl: string
  }[] = []

  app.post('/v3/contacts/doubleOptinConfirmation', async (c) => {
    if (c.req.header('api-key') !== FAKE_BREVO_KEY)
      return c.json({ code: 'unauthorized', message: 'Key not found' }, 401)
    const failed = failing.shift()
    if (failed !== undefined)
      return c.json({ code: 'failing', message: 'Failing' }, failed as 500)
    const sent = await c.req.json<{
      email?: string
      includeListIds?: number[]
      templateId?: number
      redirectionUrl?: string
    }>()
    if (
      sent.email === undefined ||
      !sent.email.includes('@') ||
      sent.includeListIds === undefined ||
      sent.templateId === undefined ||
      sent.redirectionUrl === undefined
    )
      return c.json(
        { code: 'missing_parameter', message: 'Missing parameter' },
        400
      )
    confirmations.push({
      email: sent.email,
      includeListIds: sent.includeListIds,
      templateId: sent.templateId,
      redirectionUrl: sent.redirectionUrl,
    })
    return c.body(null, 201)
  })

  // For tests: every confirmation email the fake would have sent, in order.
  app.get('/_fake/brevo/confirmations', (c) => c.json({ confirmations }))

  // For tests: the next `times` asks fail with `status`, such as 503.
  app.post('/_fake/brevo/fail', async (c) => {
    const { status, times } = await c.req.json<{
      status: number
      times: number
    }>()
    for (let i = 0; i < times; i += 1) failing.push(status)
    return c.json({ failing: failing.length })
  })
}
