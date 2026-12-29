// Runs Maestro with this checkout's local API, fake Intervals.icu, fake RevenueCat and bundler, whose ports dev-env and Expo pick, so a flow can make a watch sync or a subscription end.
import { execFileSync, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'

import { deleteUser, developmentKey, testUsers } from './clerk-test-users.mjs'
import { giveStoreKit, reinstall } from './storekit.mjs'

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
if (
  services?.api?.url === undefined ||
  services.intervals?.url === undefined ||
  services.revenuecat?.url === undefined
) {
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

// Takes connections and never answers, like a network that blocks TrainWise: the system accepts them while this script waits for Maestro.
// The app hanging up is no error here.
const silent = createServer((socket) => socket.on('error', () => {})).listen(
  0,
  '127.0.0.1'
)
await once(silent, 'listening')
const silentUrl = `http://127.0.0.1:${silent.address().port}`

// Names this run in the address of each User a flow signs up, through maestro/scripts/test-address.js, so the run deletes only its own.
const runTag = `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`
// Stopping the run stops Maestro, but this script carries on, to delete the run's test Users below.
process.on('SIGINT', () => {})
process.on('SIGTERM', () => {})
const maestro = (tags, flows = args.length === 0 ? ['maestro'] : args) =>
  spawnSync(
    'maestro',
    [
      'test',
      ...tags,
      '-e',
      `API_URL=${services.api.url}`,
      '-e',
      `INTERVALS_URL=${services.intervals.url}`,
      '-e',
      `REVENUECAT_URL=${services.revenuecat.url}`,
      '-e',
      `RUN_TAG=${runTag}`,
      '-e',
      `SILENT_URL=${silentUrl}`,
      ...bundler,
      ...theme,
      ...flows,
    ],
    { cwd: mobile, stdio: 'inherit' }
  ).status

// A flow cannot set the text size it needs, so those tagged `largest-text` run after the rest, with the simulator at its largest text size and then back.
const LARGEST = 'largest-text'
const files = args.filter((arg) => arg.endsWith('.yaml'))
// A flow that opens the App Store's sheet needs the StoreKit file, which goes with the app's state, so each tagged `storekit` runs on its own too, on the app installed afresh, without what the one before bought or typed.
const STOREKIT = 'storekit'
const tagged = (tag, among = files) =>
  among.filter((file) =>
    readFileSync(resolve(mobile, file), 'utf8').includes(`- ${tag}`)
  )
const largest = tagged(LARGEST)
const storeKit = tagged(
  STOREKIT,
  files.length > 0
    ? files
    : readdirSync(join(mobile, 'maestro'))
        .filter((name) => name.endsWith('.yaml'))
        .map((name) => `maestro/${name}`)
)
const withoutFlows = args.filter(
  (arg) => arg !== 'maestro' && !files.includes(arg)
)
const contentSize = (...size) =>
  spawnSync(
    'xcrun',
    ['simctl', 'ui', device ?? 'booted', 'content_size', ...size],
    { encoding: 'utf8' }
  ).stdout?.trim()
const bootedDevice = () =>
  Object.values(
    JSON.parse(
      execFileSync('xcrun', ['simctl', 'list', 'devices', 'booted', '-j'], {
        encoding: 'utf8',
      })
    ).devices
  ).flat()[0].udid
const statuses = []
if (files.length === 0 || largest.length + storeKit.length < files.length)
  statuses.push(maestro([`--exclude-tags=${LARGEST},${STOREKIT}`]))
for (const flow of storeKit) {
  if (statuses.includes(null)) break
  const simulator = device ?? bootedDevice()
  reinstall(simulator)
  giveStoreKit(simulator)
  statuses.push(maestro([], [...withoutFlows, flow]))
}
// Null when the run was stopped.
if (!statuses.includes(null) && (files.length === 0 || largest.length > 0)) {
  const before = contentSize()
  contentSize('accessibility-extra-extra-extra-large')
  statuses.push(maestro([`--include-tags=${LARGEST}`]))
  contentSize(before || 'large')
}

// Clerk's development instance holds at most 100 Users, so the test Users this run signed up go once it is over, pass or fail.
// The local API cannot delete them, even in a flow that deletes its account, since it talks to a fake Clerk.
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
process.exit(statuses.every((status) => status === 0) ? 0 : 1)
