// A process of its own, because a lane slot is held until its process exits.
import { startTestEnvironment } from '@evandam93/dev-env'

await startTestEnvironment('backend', {
  lane: Number(process.argv[2]),
  without: [],
})
