import { addFakeClaude } from './claude'
import { addFakeClerk } from './clerk'
import { fakeIntervals } from './app'
import { addFakeHevy } from './hevy'
import { addFakePostHog } from './posthog'

const app = fakeIntervals()
// One Worker for every outside service, so a test lane starts one.
addFakeClerk(app)
addFakeHevy(app)
addFakeClaude(app)
addFakePostHog(app)

export default app
