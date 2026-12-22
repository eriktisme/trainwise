import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { ConsoleBackend } from '@repo/contracts'
import { getPlatformProxy } from 'wrangler'

import { laneLogDirectory } from '@/tests/logs'

/** This lane's console API over a service binding, as the console's Worker holds it; `dispose` when done. */
export const consoleBinding = async (): Promise<{
  readonly backend: ConsoleBackend
  readonly dispose: () => Promise<void>
}> => {
  // Named before Wrangler reads it, so it never finds another checkout's Worker in the machine's registry.
  const registry = join(laneLogDirectory(), 'data/registry')
  process.env.WRANGLER_REGISTRY_PATH = registry
  process.env.CLOUDFLARE_DEV_REGISTRY_PATH = registry
  const configPath = join(
    mkdtempSync(join(tmpdir(), 'console-binding-')),
    'wrangler.json'
  )
  writeFileSync(
    configPath,
    JSON.stringify({
      name: 'console-spec',
      compatibility_date: '2026-12-01',
      services: [
        {
          binding: 'BACKEND',
          service: 'trainwise-console-api',
          entrypoint: 'Console',
        },
      ],
    })
  )
  const { env, dispose } = await getPlatformProxy<{ BACKEND: ConsoleBackend }>({
    configPath,
    envFiles: [],
    persist: false,
    remoteBindings: false,
  })
  return { backend: env.BACKEND, dispose }
}
