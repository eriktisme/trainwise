import { ANSWER_EMAIL_COOKIE } from '../../waitlist/answer'
import { joinWaitlist } from '../../waitlist/join'
import type { JoinResult } from '../../waitlist/schema'

const STATUS: Readonly<Record<JoinResult, number>> = {
  joined: 200,
  invalid: 400,
  failed: 502,
}

/*
 * The waitlist form posts here. With JavaScript it asks for JSON and shows
 * the answer in place; without, the browser follows the redirect to the
 * answer's own page, so the home page stays the same for everyone and cacheable.
 */
export const POST = async (request: Request): Promise<Response> => {
  const form = await request.formData().catch(() => new FormData())
  const email = form.get('email')
  const result = await joinWaitlist(
    { email },
    {
      url: process.env.CLERK_API_URL ?? '',
      secretKey: process.env.CLERK_SECRET_KEY ?? '',
    }
  )
  if (request.headers.get('Accept')?.includes('application/json'))
    return Response.json({ result }, { status: STATUS[result] })
  const headers = new Headers({ Location: `/waitlist/answer?result=${result}` })
  // The address rides in a short cookie for the answer page only, never in an address bar or a log.
  if (typeof email === 'string' && email !== '')
    headers.set(
      'Set-Cookie',
      `${ANSWER_EMAIL_COOKIE}=${encodeURIComponent(email.slice(0, 320))}; Path=/waitlist/answer; Max-Age=60; HttpOnly; SameSite=Lax${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`
    )
  return new Response(null, { status: 303, headers })
}
