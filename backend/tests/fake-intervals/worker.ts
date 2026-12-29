import { WorkerEntrypoint } from 'cloudflare:workers'

import { addFakeBetterStack } from './better-stack'
import { addFakeBrevo } from './brevo'
import { addFakeClaude } from './claude'
import { addFakeClerk } from './clerk'
import { fakeIntervals } from './app'
import { addFakeEmail, fakeSend } from './email'
import { addFakeHevy } from './hevy'
import { addFakePostHog } from './posthog'
import { addFakeTurnstile } from './turnstile'

const app = fakeIntervals()
// One Worker for every outside service, so a test lane starts one.
addFakeClerk(app)
addFakeHevy(app)
addFakeClaude(app)
addFakePostHog(app)
addFakeTurnstile(app)
addFakeBetterStack(app)
addFakeBrevo(app)
addFakeEmail(app)

/** Cloudflare's Email Sending, as a Worker's EMAIL binding. */
export class Email extends WorkerEntrypoint {
  send(email: Parameters<typeof fakeSend>[0]) {
    return fakeSend(email)
  }
}

export default app
