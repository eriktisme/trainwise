import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'

/** Where the Worker checks a request's Access token: the Zero Trust team that signs it, and the console's Access application. */
export interface AccessSettings {
  /** The team's domain, such as eriktisme.cloudflareaccess.com. */
  readonly teamDomain: string
  /** The console application's audience tag, its `aud`. */
  readonly audience: string
}

// One key set per team for the isolate's life, so a request reuses the keys the last one fetched.
const teamKeys = new Map<string, JWTVerifyGetKey>()

const keysOf = (teamDomain: string): JWTVerifyGetKey => {
  let keys = teamKeys.get(teamDomain)
  if (keys === undefined) {
    keys = createRemoteJWKSet(
      new URL(`https://${teamDomain}/cdn-cgi/access/certs`)
    )
    teamKeys.set(teamDomain, keys)
  }
  return keys
}

/**
 * The email of the operator Access let in, or undefined when the request carries no token Access signed for the console.
 * Checked here rather than trusting that Access sits in front, so a route Access does not cover still serves nothing.
 */
export const operatorOf = async (
  request: Request,
  settings: AccessSettings,
  keys: JWTVerifyGetKey = keysOf(settings.teamDomain)
): Promise<string | undefined> => {
  const token = request.headers.get('Cf-Access-Jwt-Assertion')
  if (token === null) return undefined
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: `https://${settings.teamDomain}`,
      audience: settings.audience,

      algorithms: ['RS256'],
    })
    return typeof payload.email === 'string' ? payload.email : undefined
  } catch {
    return undefined
  }
}
