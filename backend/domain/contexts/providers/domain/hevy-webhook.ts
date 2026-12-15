import { z } from 'zod'

import { isSharedSecret } from '@/domain/platform/secret'

/** Hevy's webhook body: a connected user saved a new workout; any other type is answered and ignored. */
export const HevyWebhookBody = z.object({
  type: z.string(),
  workoutId: z.string().min(1).max(128),
  userId: z.string().min(1).max(128),
})

const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')

/**
 * Whether Hevy sent this body: its `Hevy-Signature` is `sha256=` and the
 * HMAC-SHA256 of the raw body, keyed with the client secret, in hex.
 * Compared in constant time, and never true with no secret set.
 */
export const isFromHevy = async (
  rawBody: string,
  signature: string | undefined,
  clientSecret: string
): Promise<boolean> => {
  if (clientSecret === '') return false
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(clientSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const expected = `sha256=${hex(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody))
  )}`
  return isSharedSecret(signature, expected)
}
