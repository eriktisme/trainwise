import { joinWaitlist } from '../../waitlist/join'
import { formPlace } from '../../waitlist/place'
import type { JoinResult } from '../../waitlist/schema'

const STATUS: Readonly<Record<JoinResult, number>> = {
  joined: 200,
  invalid: 400,
  failed: 502,
}

/*
 * The waitlist form posts here. With JavaScript it asks for JSON and shows
 * the answer in place; without, the browser follows the redirect back to the
 * form it came from, which shows the same answer.
 */
export const POST = async (request: Request): Promise<Response> => {
  const form = await request.formData().catch(() => new FormData())
  const result = await joinWaitlist(
    { email: form.get('email') },
    {
      url: process.env.CLERK_API_URL ?? '',
      secretKey: process.env.CLERK_SECRET_KEY ?? '',
    }
  )
  if (request.headers.get('Accept')?.includes('application/json'))
    return Response.json({ result }, { status: STATUS[result] })
  const place = formPlace(form.get('form'))
  // Relative, so it holds behind any host or proxy.
  const back = `/?waitlist=${result}&form=${place}#${place === 'hero' ? 'top' : 'join'}`
  return new Response(null, { status: 303, headers: { Location: back } })
}
