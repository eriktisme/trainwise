import { addFakeClerk } from './clerk'
import { fakeIntervals } from './app'

const app = fakeIntervals()
// One Worker for every outside service, so a test lane starts one.
addFakeClerk(app)

export default app
