import type { Hono } from 'hono'

// Cloudflare's documented testing keys: https://developers.cloudflare.com/turnstile/troubleshooting/testing/
export const TURNSTILE_PASSING_SECRET = '1x0000000000000000000000000000000AA'
export const TURNSTILE_FAILING_SECRET = '2x0000000000000000000000000000000AA'
export const TURNSTILE_DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX'

// Like Cloudflare's siteverify with its testing secrets, which accept only the dummy token a testing site key makes.
export const addFakeTurnstile = (app: Hono): void => {
  let failing = 0

  app.post('/turnstile/v0/siteverify', async (c) => {
    const form = await c.req.formData()
    const passes =
      form.get('secret') === TURNSTILE_PASSING_SECRET &&
      form.get('response') === TURNSTILE_DUMMY_TOKEN
    if (failing > 0 || !passes) {
      failing = Math.max(0, failing - 1)
      return c.json({
        success: false,
        'error-codes': ['invalid-input-response'],
      })
    }
    return c.json({ success: true, 'error-codes': [] })
  })

  // For trying the site's form: the next `times` checks fail, as a bot's would.
  app.post('/_fake/turnstile/fail', async (c) => {
    const { times } = await c.req.json<{ times: number }>()
    failing += times
    return c.json({ failing })
  })
}
