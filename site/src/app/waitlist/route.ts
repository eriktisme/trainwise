import { ANSWER_EMAIL_COOKIE, SEASON_LOG_FIELD } from '../../waitlist/answer'
import { WaitlistRequest, type JoinResult } from '../../waitlist/schema'
import { waitlist } from '../../waitlist/service'
import { TURNSTILE_FIELD } from '../../waitlist/turnstile'
import type { Start } from '../../waitlist/waitlist-form'

const STATUS: Readonly<Record<JoinResult, number>> = {
  joined: 200,
  invalid: 400,
  unverified: 403,
  failed: 502,
}

// An address and a Turnstile token fit in well under this.
const MOST_BYTES = 4096

const smallForm = async (request: Request): Promise<FormData | undefined> => {
  if (Number(request.headers.get('Content-Length') ?? 0) > MOST_BYTES)
    return undefined
  if (request.body === null) return new FormData()
  const reader = request.body.getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MOST_BYTES) {
      await reader.cancel()
      return undefined
    }
    chunks.push(new Uint8Array(value))
  }
  return new Response(new Blob(chunks), {
    headers: { 'Content-Type': request.headers.get('Content-Type') ?? '' },
  })
    .formData()
    .catch(() => new FormData())
}

// A ticked checkbox sends its value, "on" unless set; an unticked one sends nothing.
const seasonLogOf = (form: FormData): boolean =>
  form.get(SEASON_LOG_FIELD) === 'on'

const join = async (
  request: Request,
  form: FormData
): Promise<JoinResult | 'needs-javascript'> => {
  const token = form.get(TURNSTILE_FIELD)
  if (typeof token !== 'string' || token === '')
    return request.headers.get('Accept')?.includes('application/json')
      ? 'unverified'
      : 'needs-javascript'
  const parsed = WaitlistRequest.safeParse({
    email: form.get('email'),
    seasonLog: seasonLogOf(form),
  })
  if (!parsed.success) return 'invalid'
  const service = waitlist()
  if (service === undefined) return 'failed'
  return service
    .join(
      parsed.data.email,
      token,
      request.headers.get('CF-Connecting-IP') ?? '',
      parsed.data.seasonLog
    )
    .catch(() => 'failed' as const)
}

const answer = (
  request: Request,
  result: Start,
  status: number,
  email?: string,
  seasonLog = false
): Response => {
  if (request.headers.get('Accept')?.includes('application/json'))
    return Response.json({ result }, { status })
  // The choice is no one's data, so it rides in the address, and the answer page shows the box as it was.
  const headers = new Headers({
    Location: `/waitlist/answer?result=${result}${seasonLog ? `&${SEASON_LOG_FIELD}=on` : ''}`,
  })
  // The address rides in a short cookie for the answer page only, never in an address bar or a log.
  if (email !== undefined && email !== '')
    headers.set(
      'Set-Cookie',
      `${ANSWER_EMAIL_COOKIE}=${encodeURIComponent(email.slice(0, 254))}; Path=/waitlist/answer; Max-Age=60; HttpOnly; SameSite=Lax${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`
    )
  return new Response(null, { status: 303, headers })
}

// Without JavaScript the answer is its own page, so the home page stays the same for everyone and cacheable.
export const POST = async (request: Request): Promise<Response> => {
  const origin = request.headers.get('Origin')
  if (origin !== null && origin !== new URL(request.url).origin)
    return answer(request, 'invalid', 403)
  const form = await smallForm(request)
  if (form === undefined) return answer(request, 'invalid', 413)
  const result = await join(request, form)
  const email = form.get('email')
  return answer(
    request,
    result,
    result === 'needs-javascript' ? 400 : STATUS[result],
    typeof email === 'string' ? email : undefined,
    seasonLogOf(form)
  )
}
