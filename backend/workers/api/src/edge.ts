/*
 * What Cloudflare's edge lets through to the API. alchemy.run.ts turns these
 * into the zone's rules, and edge.spec.ts holds them to the routes the app
 * registers, so the two cannot drift.
 */

export const API_HOST = 'api.trainwise.dev'

// Served without a session, so the edge limits them by IP.
export const SIGNED_OUT_PATHS = ['/health', '/providers/intervals/return']

// Everything under these needs a session, which the API checks.
export const SIGNED_IN_PREFIXES = ['/v1/']

export const isServed = (path: string): boolean =>
  SIGNED_OUT_PATHS.includes(path) ||
  SIGNED_IN_PREFIXES.some((prefix) => path.startsWith(prefix))

const PATH = 'http.request.uri.path'

const signedOutPaths = `${PATH} in {${SIGNED_OUT_PATHS.map((path) => JSON.stringify(path)).join(' ')}}`

const served = [
  signedOutPaths,
  ...SIGNED_IN_PREFIXES.map(
    (prefix) => `starts_with(${PATH}, ${JSON.stringify(prefix)})`
  ),
].join(' or ')

export const UNSERVED_PATH = `http.host eq "${API_HOST}" and not (${served})`

export const EMPTY_USER_AGENT = `http.host eq "${API_HOST}" and http.user_agent eq ""`

// The Free plan's rate limiting rule may match only on the path, not the host.
export const SIGNED_OUT_REQUEST = signedOutPaths
