import { execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const [port] = process.argv.slice(2)

// dev-env keeps each environment's Wrangler dev registry here, where the local console API registers.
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
    return backend?.services.console?.running && existsSync(registry)
      ? registry
      : undefined
  } catch {
    return undefined
  }
}

const registry = backendRegistry()
if (registry === undefined)
  process.stderr.write(
    'The backend is not running, so the console can show no Athlete. Start both with: pnpm env:start backend console\n'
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
  ],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      WRANGLER_SEND_METRICS: 'false',
      ...(registry === undefined
        ? {}
        : {
            WRANGLER_REGISTRY_PATH: registry,
            CLOUDFLARE_DEV_REGISTRY_PATH: registry,
          }),
    },
  }
)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => vite.kill(signal))
vite.on('exit', (code) => process.exit(code ?? 1))
