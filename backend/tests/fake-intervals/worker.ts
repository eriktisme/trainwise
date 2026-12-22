import { addFakeBetterStack } from './better-stack'
import { addFakeBrevo } from './brevo'
import { addFakeClaude } from './claude'
import { addFakeClerk } from './clerk'
import { fakeIntervals } from './app'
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

export default app
