/*
 * What Cloudflare's edge lets through to the API. The rule expressions and
 * isServed are both built from the two lists below; alchemy.run.ts deploys the
 * expressions, and edge.spec.ts holds the lists to the routes the app registers.
 */

export const API_HOST = 'api.trainwise.dev'

// Served without a session, so the edge limits them by IP.
export const SIGNED_OUT_PATHS = [
  '/health',
  '/providers/intervals/return',
  '/providers/hevy/callback',
]

// Served without a session or a rate limit by IP: the API refuses any without its secret or signature, and Intervals.icu or Hevy may send many at once.
export const WEBHOOK_PATHS = [
  '/providers/intervals/webhook',
  '/providers/hevy/webhook',
  '/webhooks/clerk',
]

/*
 * The trainwise.dev site's waitlist form, which a person sends once or twice.
 * Not the API's: it is only limited by IP with the paths above, so a script
 * cannot fill Clerk's waitlist, since the one rate limiting rule spans the zone.
 */
export const SITE_FORM_PATHS = ['/waitlist']

// Everything under these needs a session, which the API checks.
export const SIGNED_IN_PREFIXES = ['/v1/']

export const isServed = (path: string): boolean =>
  SIGNED_OUT_PATHS.includes(path) ||
  WEBHOOK_PATHS.includes(path) ||
  SIGNED_IN_PREFIXES.some((prefix) => path.startsWith(prefix))

const PATH = 'http.request.uri.path'

const signedOutPaths = `${PATH} in {${SIGNED_OUT_PATHS.map((path) => JSON.stringify(path)).join(' ')}}`

const served = [
  signedOutPaths,
  `${PATH} in {${WEBHOOK_PATHS.map((path) => JSON.stringify(path)).join(' ')}}`,
  ...SIGNED_IN_PREFIXES.map(
    (prefix) => `starts_with(${PATH}, ${JSON.stringify(prefix)})`
  ),
].join(' or ')

export const UNSERVED_PATH = `http.host eq "${API_HOST}" and not (${served})`

export const EMPTY_USER_AGENT = `http.host eq "${API_HOST}" and http.user_agent eq ""`

/*
 * The Free plan's rate limiting rule may match only on the path, not the host:
 * https://developers.cloudflare.com/waf/rate-limiting-rules/#availability
 */
export const SIGNED_OUT_REQUEST = `${PATH} in {${[...SIGNED_OUT_PATHS, ...SITE_FORM_PATHS].map((path) => JSON.stringify(path)).join(' ')}}`
