/*
 * Starts one test lane and exits, which frees the lane slot it took while the
 * lane keeps running for the files that use it. `lanes.ts` runs it in a
 * process of its own because a slot is held until its process exits.
 */
import { startTestEnvironment } from '@evandam93/dev-env'

await startTestEnvironment('backend', {
  lane: Number(process.argv[2]),
  without: [],
})
