import { verifyToken } from '@clerk/backend'

/** Who a request is from: the Clerk user ID its session token names, and the sign-in it was made with, which each phone has its own of. */
export interface Session {
  readonly userId: string
  readonly sessionId: string
}

export type SessionCheck =
  | { readonly ok: true; readonly session: Session }
  | { readonly ok: false; readonly reason: 'missing' | 'invalid' }

export interface SessionKeys {
  /** Clerk's PEM public key, which verifies a token without a network call. */
  readonly jwtKey: string
  /** The Clerk instance's Frontend API URL; a token from any other instance is refused. */
  readonly issuer: string
}

const BEARER = /^Bearer (\S+)$/

/*
 * The phone sends its Clerk session token as a bearer token. A session is
 * accepted only when Clerk signed it, for this instance, and it is current;
 * any other token is refused the same way, so a caller learns nothing from
 * which check failed.
 */
export const checkSession = async (
  authorization: string | undefined,
  keys: SessionKeys
): Promise<SessionCheck> => {
  if (keys.jwtKey === '' || keys.issuer === '')
    throw new Error('Sessions cannot be checked without a key and an issuer.')
  const token = BEARER.exec(authorization ?? '')?.[1]
  if (token === undefined) return { ok: false, reason: 'missing' }
  try {
    const { sub, sid } = await verifyToken(token, {
      jwtKey: keys.jwtKey,
      issuer: keys.issuer,
    })
    return { ok: true, session: { userId: sub, sessionId: sid } }
  } catch {
    return { ok: false, reason: 'invalid' }
  }
}
