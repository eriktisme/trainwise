import * as Sentry from '@sentry/cloudflare'

import { scrubEvent } from '@/domain/platform/sentry'

import { type ApiEnv, app } from './app'

export type { ApiEnv } from './app'

export default Sentry.withSentry(
  (env: ApiEnv) => ({
    // Empty locally, so nothing local reaches Sentry.
    dsn: env.SENTRY_DSN,
    environment: env.ENVIRONMENT,
    beforeSend: (event, hint) => scrubEvent(event, hint.originalException),
  }),
  app
)

export { Waitlist } from './waitlist'
