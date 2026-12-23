import { exportSPKI, generateKeyPair, SignJWT } from 'jose'

/*
 * A stand-in for a Clerk instance: a key pair made for one test run, which
 * signs session tokens shaped like Clerk's. The API is handed only the public
 * key, as it is Clerk's deployed, so a test reaches the same verification a
 * real phone does.
 */
export const localClerk = async (
  issuer = 'https://local-only.clerk.accounts.dev'
) => {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const jwtKey = await exportSPKI(publicKey)

  const sessionToken = (
    userId: string,
    options: {
      readonly expiresIn?: number
      readonly issuer?: string
      /** The sign-in, which each phone has its own of. */
      readonly sessionId?: string
    } = {}
  ): Promise<string> => {
    const now = Math.floor(Date.now() / 1000)
    return (
      new SignJWT({ sid: options.sessionId ?? `sess_${userId}` })
        // Clerk marks a session token by its category, and refuses one without it.
        .setProtectedHeader({
          alg: 'RS256',
          typ: 'JWT',
          cat: 'cl_B7d4PD111AAA',
        })
        .setSubject(userId)
        .setIssuer(options.issuer ?? issuer)
        .setIssuedAt(now - 5)
        .setNotBefore(now - 5)
        .setExpirationTime(now + (options.expiresIn ?? 60))
        .sign(privateKey)
    )
  }

  return { issuer, jwtKey, sessionToken }
}

/*
 * Signs a webhook as Svix signs Clerk's: an HMAC-SHA256, keyed with the
 * secret after its whsec_ prefix, of the message's ID, timestamp and body.
 */
export const signedClerkWebhook = async (
  secret: string,
  event: { readonly type: string; readonly data: Record<string, unknown> },
  sentAt = new Date()
): Promise<{ headers: Record<string, string>; body: string }> => {
  const id = `msg_${crypto.randomUUID()}`
  const timestamp = String(Math.floor(sentAt.getTime() / 1000))
  const body = JSON.stringify({ object: 'event', ...event })
  const key = await crypto.subtle.importKey(
    'raw',
    Buffer.from(secret.replace(/^whsec_/, ''), 'base64'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${id}.${timestamp}.${body}`)
  )
  return {
    headers: {
      'Content-Type': 'application/json',
      'svix-id': id,
      'svix-timestamp': timestamp,
      'svix-signature': `v1,${Buffer.from(signature).toString('base64')}`,
    },
    body,
  }
}
