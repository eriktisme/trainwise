// Runs Maestro with this checkout's local API and fake Intervals.icu, whose ports dev-env picks, so a flow can make a watch sync.
import { execFileSync, spawnSync } from 'node:child_process'
import { join } from 'node:path'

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
const args = process.argv.slice(2)
const { status } = spawnSync(
  'maestro',
  [
    'test',
    '-e',
    `API_URL=${services.api.url}`,
    '-e',
    `INTERVALS_URL=${services.intervals.url}`,
    ...(args.length === 0 ? ['maestro'] : args),
  ],
  { cwd: mobile, stdio: 'inherit' }
)
process.exit(status ?? 1)
