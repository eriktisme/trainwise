import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { ConsoleBackend } from '@repo/contracts'
import { getPlatformProxy } from 'wrangler'

import type { WaitlistJoin } from '@/domain/platform/waitlist'
import { laneLogDirectory } from '@/tests/logs'

const SERVICES = {
  Console: 'trainwise-console-api',
  Waitlist: 'trainwise-api',
} as const

interface Backends {
  readonly Console: ConsoleBackend
  readonly Waitlist: {
    join(
      email: string,
      token: string,
      ip: string,
      seasonLog: boolean
    ): Promise<WaitlistJoin>
  }
}

/** An entrypoint of this lane's Workers over a service binding, as another Worker holds it; `dispose` when done. */
export const serviceBinding = async <Name extends keyof typeof SERVICES>(
  entrypoint: Name
): Promise<{
  readonly backend: Backends[Name]
  readonly dispose: () => Promise<void>
}> => {
  // Named before Wrangler reads it, so it never finds another checkout's Worker in the machine's registry.
  const registry = join(laneLogDirectory(), 'data/registry')
  process.env.WRANGLER_REGISTRY_PATH = registry
  process.env.CLOUDFLARE_DEV_REGISTRY_PATH = registry
  const configPath = join(
    mkdtempSync(join(tmpdir(), 'service-binding-')),
    'wrangler.json'
  )
  writeFileSync(
    configPath,
    JSON.stringify({
      name: 'binding-spec',
      compatibility_date: '2026-12-01',
      services: [
        {
          binding: 'BACKEND',
          service: SERVICES[entrypoint],
          entrypoint,
        },
      ],
    })
  )
  const { env, dispose } = await getPlatformProxy<{ BACKEND: Backends[Name] }>({
    configPath,
    envFiles: [],
    persist: false,
    remoteBindings: false,
  })
  return { backend: env.BACKEND, dispose }
}
