// Runs vinext's dev server, `vite dev`, on the one port dev-env gave it, pointed at the fake Clerk that the backend's fake Intervals.icu Worker serves.
import { execFileSync, spawn } from 'node:child_process'
import { join } from 'node:path'

const [port, mode] = process.argv.slice(2)

// The fake Clerk's key, from backend/tests/fake-intervals/clerk.ts; never a real Clerk key.
const FAKE_CLERK_SECRET = 'sk_test_local_only'

const fakeClerkUrl = () => {
  try {
    const info = JSON.parse(
      execFileSync(
        join(import.meta.dirname, 'node_modules/.bin/dev-env'),
        ['info', '--json'],
        { encoding: 'utf8' }
      )
    )
    const backend = info.environments.find(
      (environment) =>
        environment.target === 'backend' && environment.mode === 'dev'
    )
    const intervals = backend?.services.intervals
    return intervals?.running ? `http://${intervals.address}` : undefined
  } catch {
    return undefined
  }
}

// A test reaches no Clerk; the page and its head need none.
const clerkUrl = mode === 'test' ? undefined : fakeClerkUrl()
if (clerkUrl === undefined && mode !== 'test')
  process.stderr.write(
    "The backend's fake Clerk is not running, so the waitlist form will say it couldn't reach TrainWise. Start both with: pnpm env:start backend site\n"
  )

const vite = spawn(
  'pnpm',
  [
    'exec',
    'vite',
    'dev',
    '--port',
    port,
    '--strictPort',
    '--host',
    '127.0.0.1',
    // A test's server runs beside a developer's on purpose, so it skips Vite's one-server lock and keeps its own cache.
    ...(mode === 'test' ? ['--bypass-lock'] : []),
  ],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      CLERK_API_URL: clerkUrl ?? '',
      CLERK_SECRET_KEY: clerkUrl === undefined ? '' : FAKE_CLERK_SECRET,
      ...(mode === 'test' ? { VITE_CACHE_DIR: 'node_modules/.vite-test' } : {}),
    },
  }
)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => vite.kill(signal))
vite.on('exit', (code) => process.exit(code ?? 1))
