// Deletes the test Users the Maestro flows sign up from Clerk's development instance, which holds at most 100 Users.
// A flow deletes its own User at the end, so this removes what failed runs leave behind; `--list` only counts them.
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const CLERK_API = 'https://api.clerk.com/v1'
// The address every other flow shares, which must stay.
const SHARED_ADDRESS = 'maestro+clerk_test@trainwise.dev'
// Another checkout may be running a flow right now, whose User is still in use.
const IN_USE_MINUTES = 15

const listOnly = process.argv.includes('--list')

// The same file, and the same loader, as the backend's own dev-env.ts.
const envFile = join(import.meta.dirname, '../../backend/.env')
if (!existsSync(envFile)) {
  process.stderr.write(
    'No backend/.env: copy it into this checkout first, as backend/README.md says.\n'
  )
  process.exit(1)
}
process.loadEnvFile(envFile)
const secretKey = process.env.CLERK_SECRET_KEY ?? ''
// A development instance's key starts sk_test_ and production's sk_live_, so this never touches real people.
if (!secretKey.startsWith('sk_test_')) {
  process.stderr.write(
    secretKey === ''
      ? 'Refused: backend/.env has no CLERK_SECRET_KEY.\n'
      : "Refused: backend/.env's CLERK_SECRET_KEY is not a development instance's key, which starts sk_test_.\n"
  )
  process.exit(1)
}

const clerk = async (path, init = {}) => {
  for (;;) {
    const response = await fetch(`${CLERK_API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${secretKey}` },
    })
    if (response.status === 429) {
      const seconds = Number(response.headers.get('Retry-After') ?? 1)
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000))
      continue
    }
    if (!response.ok)
      throw new Error(
        `Clerk answered ${response.status} to ${init.method ?? 'GET'} ${path}`
      )
    return response.json()
  }
}

const isFlowAddress = (address) =>
  address !== SHARED_ADDRESS &&
  address.startsWith('maestro-') &&
  address.includes('+clerk_test@')

const testUsers = async () => {
  const users = []
  for (let offset = 0; ; offset += 500) {
    const page = await clerk(
      `/users?email_address_query=${encodeURIComponent('+clerk_test')}&limit=500&offset=${offset}`
    )
    users.push(...page)
    if (page.length < 500) return users
  }
}

const all = await testUsers()
const matching = all
  .map((user) => ({
    id: user.id,
    createdAt: user.created_at,
    address: user.email_addresses
      .map((email) => email.email_address)
      .find(isFlowAddress),
  }))
  .filter((user) => user.address !== undefined)
const cutoff = Date.now() - IN_USE_MINUTES * 60 * 1000
const old = matching.filter((user) => user.createdAt < cutoff)

process.stdout.write(
  `${matching.length} flow test Users, ${old.length} older than ${IN_USE_MINUTES} minutes\n`
)
if (listOnly) {
  for (const user of matching) process.stdout.write(`  ${user.address}\n`)
  process.exit(0)
}

for (const user of old) {
  await clerk(`/users/${user.id}`, { method: 'DELETE' })
  process.stdout.write(`deleted ${user.address}\n`)
}
process.stdout.write(
  `Deleted ${old.length}; kept ${matching.length - old.length} that may be in use\n`
)
