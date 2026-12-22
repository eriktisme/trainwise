import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import type { ConsoleBackend } from '@repo/contracts'
import { getPlatformProxy } from 'wrangler'

// `cloudflare:workers` in Node, reaching the local console API through the backend's Wrangler dev registry.
interface Bindings {
  readonly BACKEND: ConsoleBackend
}

let proxy: ReturnType<typeof getPlatformProxy<Bindings>> | undefined

const bindings = () => {
  // Without it Wrangler would look in the machine's shared registry, and could reach another checkout's backend.
  if (process.env.WRANGLER_REGISTRY_PATH === undefined)
    throw new Error(
      'The backend is not running. Start both with: pnpm env:start backend console'
    )
  const folder = join(import.meta.dirname, 'node_modules/.cache/local-bindings')
  mkdirSync(folder, { recursive: true })
  const configPath = join(folder, 'wrangler.json')
  writeFileSync(
    configPath,
    JSON.stringify({
      name: 'console-local',
      compatibility_date: '2026-12-01',
      // The console API's name in backend/workers/console/wrangler.json.
      services: [
        {
          binding: 'BACKEND',
          service: 'trainwise-console-api',
          entrypoint: 'Console',
        },
      ],
    })
  )
  return getPlatformProxy<Bindings>({
    configPath,
    envFiles: [],
    persist: false,
    remoteBindings: false,
  })
}

// Every method of the contract, forwarded, so a new one works here too.
export const env: Bindings = {
  BACKEND: new Proxy({} as ConsoleBackend, {
    get:
      (_, method: string) =>
      async (...args: unknown[]) => {
        proxy ??= Promise.resolve().then(bindings)
        const { BACKEND } = (await proxy).env
        const answer = await (
          BACKEND as unknown as Record<
            string,
            (...args: unknown[]) => Promise<unknown>
          >
        )[method]?.(...args)
        // Wrangler answers with its own objects, which React refuses to send to the browser; a deployed Worker gets plain ones.
        return JSON.parse(JSON.stringify(answer))
      },
  }),
}
