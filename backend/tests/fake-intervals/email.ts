import type { Hono } from 'hono'

import type { EmailBinding } from '@/domain/platform/email'

type Sent = Parameters<EmailBinding['send']>[0] & { readonly messageId: string }

const sent: Sent[] = []
const failing: string[] = []

/** Sends nothing: it keeps each email, or fails with the next code asked for. */
export const fakeSend: EmailBinding['send'] = async (email) => {
  const code = failing.shift()
  if (code !== undefined)
    throw new Error(`${code}: could not send to ${email.to}.`)
  const messageId = `<fake-${sent.length + 1}@example.net>`
  sent.push({ ...email, messageId })
  return { messageId }
}

export const addFakeEmail = (app: Hono): void => {
  // Every email it would have sent, in order.
  app.get('/_fake/email/sent', (c) => c.json({ sent }))

  // The next email fails with this code, such as E_SENDER_DOMAIN_NOT_AVAILABLE.
  app.post('/_fake/email/fail', async (c) => {
    failing.push((await c.req.json<{ code: string }>()).code)
    return c.json({ failing: failing.length })
  })
}
