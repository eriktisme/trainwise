// Runs Maestro with this checkout's local API, fake Intervals.icu and bundler, whose ports dev-env and Expo pick, so a flow can make a watch sync.
import { execFileSync, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'

import { deleteUser, developmentKey, testUsers } from './clerk-test-users.mjs'

const mobile = join(import.meta.dirname, '..')
const root = join(mobile, '..')
const info = JSON.parse(
  execFileSync(join(root, 'node_modules/.bin/dev-env'), ['info', '--json'], {
    cwd: root,
    encoding: 'utf8',
  })
)
const services = info.environments.find(
  ({ target, mode }) => target === 'backend' && mode === 'dev'
)?.services
if (services?.api?.url === undefined || services.intervals?.url === undefined) {
  process.stderr.write('Start the backend first: pnpm env:start backend\n')
  process.exit(1)
}

// Every port a node process listens on, since Expo moves past 8081 when another checkout has it.
const listening = () => {
  const { stdout } = spawnSync(
    'lsof',
    ['-nP', '-a', '-c', 'node', '-iTCP', '-sTCP:LISTEN', '-Fn'],
    { encoding: 'utf8' }
  )
  return [
    ...new Set([...stdout.matchAll(/^n.*:(\d+)$/gm)].map(([, port]) => port)),
  ]
}

// Expo's manifest names the project it serves, so a flow never runs another checkout's code; a busy bundler takes seconds to answer.
const servesThisCheckout = async (port) => {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/`, {
      headers: { 'expo-platform': 'ios' },
      signal: AbortSignal.timeout(15_000),
    })
    const manifest = await response.json()
    return manifest.extra?.expoClient?.['_internal']?.projectRoot === mobile
  } catch {
    return false
  }
}

const args = process.argv.slice(2)
const ownPort = async () => {
  const ports = listening()
  const serves = await Promise.all(ports.map(servesThisCheckout))
  return ports.find((_, index) => serves[index])
}
const portGiven = args.some((arg) => arg.startsWith('BUNDLER_PORT='))
const port = portGiven ? undefined : await ownPort()
if (!portGiven && port === undefined) {
  process.stderr.write(
    "Start this checkout's bundler first: pnpm --filter mobile ios, or pnpm --filter mobile start\n"
  )
  process.exit(1)
}
const bundler = port === undefined ? [] : ['-e', `BUNDLER_PORT=${port}`]

// The simulator's own appearance names the screenshots, so a dark run never files them as `-default`; an explicit THEME= still wins.
const deviceAt = args.findIndex((arg) => /^--(device|udid)(=|$)/.test(arg))
const device =
  deviceAt === -1
    ? undefined
    : args[deviceAt].includes('=')
      ? args[deviceAt].split('=')[1]
      : args[deviceAt + 1]
const appearance =
  device === undefined || args.some((arg) => arg.startsWith('THEME='))
    ? undefined
    : spawnSync('xcrun', ['simctl', 'ui', device, 'appearance'], {
        encoding: 'utf8',
      }).stdout?.trim()
const theme =
  appearance === 'light' || appearance === 'dark'
    ? ['-e', `THEME=${appearance}`]
    : []

// Names this run in the address of each User a flow signs up, through maestro/scripts/test-address.js, so the run deletes only its own.
const runTag = `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`
// Stopping the run stops Maestro, but this script carries on, to delete the run's test Users below.
process.on('SIGINT', () => {})
process.on('SIGTERM', () => {})
const { status } = spawnSync(
  'maestro',
  [
    'test',
    '-e',
    `API_URL=${services.api.url}`,
    '-e',
    `INTERVALS_URL=${services.intervals.url}`,
    '-e',
    `RUN_TAG=${runTag}`,
    ...bundler,
    ...theme,
    ...(args.length === 0 ? ['maestro'] : args),
  ],
  { cwd: mobile, stdio: 'inherit' }
)

// Clerk's development instance holds at most 100 Users, so the test Users this run signed up go once it is over, pass or fail.
const { key, refused } = developmentKey()
if (key === undefined) {
  process.stderr.write(
    `Left this run's test Users in Clerk, since ${refused}; pnpm --filter mobile e2e:clean-users deletes them later.\n`
  )
} else {
  const ours = (await testUsers(key)).filter((user) =>
    user.address.includes(`-${runTag}-`)
  )
  for (const user of ours) {
    await deleteUser(key, user)
    process.stdout.write(`Deleted ${user.address} from Clerk\n`)
  }
}
process.exit(status ?? 1)
