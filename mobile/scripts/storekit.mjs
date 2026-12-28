// Hands TrainWise.storekit, a stand-in for the App Store, to the app installed on a simulator, as a run from Xcode does, with no purchase made yet.
// Apple documents no command for it, so if prices stop loading after an Xcode update, run the app from Xcode and see where the file went.
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = 'dev.trainwise.app'
const STOREKIT_GROUP = 'group.com.apple.storekit'
// The simulator's own App Store server, which remembers what was bought even once the app is gone.
const STORE_SERVER = 'com.apple.ASOctaneSupportXPCService'

const run = (command, ...args) =>
  execFileSync(command, args, { encoding: 'utf8' }).trim()

const identifierOf = (container) => {
  const metadata = join(
    container,
    '.com.apple.mobile_container_manager.metadata.plist'
  )
  return existsSync(metadata)
    ? run('plutil', '-extract', 'MCMMetadataIdentifier', 'raw', metadata)
    : undefined
}

/** Installs the app on this simulator again, without the state it had, as Maestro's clearState does. */
export const reinstall = (device) => {
  const copy = join(mkdtempSync(join(tmpdir(), 'trainwise-')), 'TrainWise.app')
  cpSync(run('xcrun', 'simctl', 'get_app_container', device, APP), copy, {
    recursive: true,
    verbatimSymlinks: true,
  })
  run('xcrun', 'simctl', 'uninstall', device, APP)
  run('xcrun', 'simctl', 'install', device, copy)
  rmSync(dirname(copy), { recursive: true })
}

/** Gives the app on this simulator the StoreKit configuration, forgetting what it bought; the app must be installed. */
export const giveStoreKit = (device) => {
  const containers = join(
    homedir(),
    'Library/Developer/CoreSimulator/Devices',
    device,
    'data/Containers'
  )
  const containerOf = (kind, identifier) =>
    readdirSync(join(containers, kind))
      .map((name) => join(containers, kind, name))
      .find((container) => identifierOf(container) === identifier)
  const storeKit = containerOf('Shared/AppGroup', STOREKIT_GROUP)
  if (storeKit === undefined)
    throw new Error(`${device} has no StoreKit data; boot it once first.`)
  // Absent until the first purchase on this simulator.
  const server = containerOf('Data/System', STORE_SERVER)
  if (server !== undefined)
    for (const file of ['store.db', 'store.db-shm', 'store.db-wal'])
      rmSync(join(server, 'Documents/Persistence', file), { force: true })
  const folder = join(storeKit, 'Documents/Persistence/Octane', APP)
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  cpSync(
    join(import.meta.dirname, '../TrainWise.storekit'),
    join(folder, 'Configuration.storekit')
  )
  // It keeps the purchases in memory.
  run(
    'xcrun',
    'simctl',
    'spawn',
    device,
    'launchctl',
    'kickstart',
    '-k',
    'user/foreground/com.apple.storekitd'
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [device] = process.argv.slice(2)
  if (device === undefined) {
    process.stderr.write(
      'Name the simulator: pnpm --filter mobile storekit <udid>\n'
    )
    process.exit(1)
  }
  giveStoreKit(device)
}
