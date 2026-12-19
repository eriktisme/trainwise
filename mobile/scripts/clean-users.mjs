// Deletes the flows' test Users that runs left behind in Clerk's development instance; `--list` only counts them.
// `pnpm --filter mobile e2e` deletes its own run's Users, so this is for a run that was killed, or one from before it did.
import { deleteUser, developmentKey, flowUsers } from './clerk-test-users.mjs'

// Another checkout may be running a flow right now, whose User is still in use.
const IN_USE_MINUTES = 15

const { key, refused } = developmentKey()
if (key === undefined) {
  process.stderr.write(`Refused: ${refused}.\n`)
  process.exit(1)
}

const matching = await flowUsers(key)
const cutoff = Date.now() - IN_USE_MINUTES * 60 * 1000
const old = matching.filter((user) => user.createdAt < cutoff)

process.stdout.write(
  `${matching.length} flow test Users, ${old.length} older than ${IN_USE_MINUTES} minutes\n`
)
if (process.argv.includes('--list')) {
  for (const user of matching) process.stdout.write(`  ${user.address}\n`)
  process.exit(0)
}

for (const user of old) {
  await deleteUser(key, user)
  process.stdout.write(`deleted ${user.address}\n`)
}
process.stdout.write(
  `Deleted ${old.length}; kept ${matching.length - old.length} that may be in use\n`
)
