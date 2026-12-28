import { z } from 'zod'

import { isSharedSecret } from '@/domain/platform/secret'

/** How far from now RevenueCat may have signed a webhook, so a captured one cannot be sent again later; it signs each retry anew. */
const TOLERANCE_SECONDS = 5 * 60

const Ids = z.array(z.string()).nullish()

// Only what is acted on, so an event type or a field RevenueCat adds later is still taken.
const Body = z.object({
  event: z.object({
    id: z.string().min(1).max(256),
    type: z.string(),
    app_user_id: z.string().nullish(),
    original_app_user_id: z.string().nullish(),
    aliases: Ids,
    // A TRANSFER names only these.
    transferred_from: Ids,
    transferred_to: Ids,
    period_type: z.string().nullish(),
    is_trial_conversion: z.boolean().nullish(),
  }),
})

/** Whose Entitlement a webhook says to read again, and the one thing it is trusted to tell. */
export interface RevenueCatEvent {
  readonly id: string
  /** Every ID the event names that could be an Athlete's; RevenueCat's own anonymous IDs are left out. */
  readonly athleteIds: readonly string[]
  readonly hadTrial: boolean
}

/** Reads the body of a webhook whose signature matched; undefined for one it cannot read. */
export const revenueCatEventOf = (
  rawBody: ArrayBuffer
): RevenueCatEvent | undefined => {
  let sent: unknown
  try {
    sent = JSON.parse(new TextDecoder().decode(rawBody))
  } catch {
    return undefined
  }
  const body = Body.safeParse(sent)
  if (!body.success) return undefined
  const { event } = body.data
  // The dashboard's test event carries made-up purchase details.
  if (event.type === 'TEST')
    return { id: event.id, athleteIds: [], hadTrial: false }
  const named = [
    event.app_user_id,
    event.original_app_user_id,
    ...(event.aliases ?? []),
    ...(event.transferred_from ?? []),
    ...(event.transferred_to ?? []),
  ]
  return {
    id: event.id,
    athleteIds: [
      ...new Set(
        named.flatMap((id) => {
          const uuid = z.uuid().safeParse(id)
          return uuid.success ? [uuid.data.toLowerCase()] : []
        })
      ),
    ],
    hadTrial:
      event.period_type === 'TRIAL' || event.is_trial_conversion === true,
  }
}

/**
 * Whether RevenueCat sent this body: its `X-RevenueCat-Webhook-Signature` is
 * `t=<unix seconds>,v1=<hex>`, the HMAC-SHA256 of `<t>.` and the exact bytes
 * of the body. Compared in constant time, and never true with no secret set.
 */
export const isFromRevenueCat = async (
  rawBody: ArrayBuffer,
  signature: string | undefined,
  secret: string,
  now: Date
): Promise<boolean> => {
  if (secret === '') return false
  const [, sentAt = '', hmac] =
    /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(signature ?? '') ?? []
  if (hmac === undefined) return false
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const signed = await crypto.subtle.sign(
    'HMAC',
    key,
    Buffer.concat([encoder.encode(`${sentAt}.`), new Uint8Array(rawBody)])
  )
  const matches = await isSharedSecret(
    hmac,
    Buffer.from(signed).toString('hex')
  )
  return (
    matches &&
    Math.abs(now.getTime() / 1000 - Number(sentAt)) <= TOLERANCE_SECONDS
  )
}
