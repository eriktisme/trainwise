import { expect, it } from 'vitest'

import { sendEmail } from './email'

it.each([
  ['E_EMAIL_SENDING_NOT_READY', { outcome: 'failed', why: 'not set up' }],
  ['E_VALIDATION_ERROR', { outcome: 'failed', why: 'refused' }],
  // Cloudflare's own fault, or none it named, says nothing about whether it went out.
  ['E_INTERNAL_SERVER_ERROR', { outcome: 'unsure' }],
  [undefined, { outcome: 'unsure' }],
])('reads what a refusal with code %s means', async (code, expected) => {
  const refused = Object.assign(new Error('Could not send to a@example.com.'), {
    code,
  })

  const sending = await sendEmail(
    { send: () => Promise.reject(refused) },
    { to: 'a@example.com', subject: '', text: '' }
  )

  expect(sending).toMatchObject(expected)
  expect(JSON.stringify(sending)).not.toContain('example.com')
})
