// Runs vinext's dev server, `vite dev`, on the one port dev-env gave it, with the waitlist bound to the backend's local API.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const [port, mode] = process.argv.slice(2)

// Cloudflare's always-passing testing key; TURNSTILE_SITE_KEY=2x00000000000000000000AB tries the always-failing one.
const TURNSTILE_SITE_KEY =
  process.env.TURNSTILE_SITE_KEY ?? '1x00000000000000000000AA'

// dev-env keeps each environment's Wrangler dev registry here, where the local API Worker registers.
const backendRegistry = () => {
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
    const registry = join(info.checkout, '.dev-env/backend/data/registry')
    return backend?.services.api?.running && existsSync(registry)
      ? registry
      : undefined
  } catch {
    return undefined
  }
}

const registry = mode === 'test' ? undefined : backendRegistry()
if (registry === undefined && mode !== 'test')
  process.stderr.write(
    "The backend's API is not running, so the waitlist form will say it couldn't reach TrainWise. Start both with: pnpm env:start backend site\n"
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
      VITE_TURNSTILE_SITE_KEY: TURNSTILE_SITE_KEY,
      WRANGLER_SEND_METRICS: 'false',
      ...(registry === undefined
        ? {}
        : {
            WRANGLER_REGISTRY_PATH: registry,
            CLOUDFLARE_DEV_REGISTRY_PATH: registry,
          }),
      ...(mode === 'test' ? { VITE_CACHE_DIR: 'node_modules/.vite-test' } : {}),
    },
  }
)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => vite.kill(signal))
vite.on('exit', (code) => process.exit(code ?? 1))
