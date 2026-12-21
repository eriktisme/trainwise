import * as Sentry from '@sentry/cloudflare'

import { scrubEvent } from '@/domain/platform/sentry'
import {
  TEST_CLOCK_HEADER,
  withRequestedClock,
} from '@/domain/platform/test-clock'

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
  {
    // Locally a test may ask for another weekday; deployed, the header is ignored.
    fetch: (request, env, context) =>
      withRequestedClock(
        env.ENVIRONMENT,
        request.headers.get(TEST_CLOCK_HEADER),
        () => app.fetch(request, env, context)
      ),
  } satisfies ExportedHandler<ApiEnv>
)

export { Waitlist } from './waitlist'
