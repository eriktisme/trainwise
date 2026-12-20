import * as Sentry from '@sentry/cloudflare'

import { scrubEvent } from '@/domain/platform/sentry'

import { app } from './app'
import type { ApiEnv } from './requests'

export type { ApiEnv } from './requests'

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
