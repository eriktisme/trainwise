import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { getPlatformProxy } from 'wrangler'

import type { WaitlistService } from './src/waitlist/service'

// `cloudflare:workers` in Node, reaching the local API's Waitlist entrypoint through the backend's Wrangler dev registry.
let proxy:
  | ReturnType<typeof getPlatformProxy<{ WAITLIST: WaitlistService }>>
  | undefined

const bindings = () => {
  // Without it Wrangler would look in the machine's shared registry, and could reach another checkout's API.
  if (process.env.WRANGLER_REGISTRY_PATH === undefined)
    throw new Error("The backend's local API is not running.")
  const folder = join(import.meta.dirname, 'node_modules/.cache/local-bindings')
  mkdirSync(folder, { recursive: true })
  const configPath = join(folder, 'wrangler.json')
  writeFileSync(
    configPath,
    JSON.stringify({
      name: 'site-local',
      compatibility_date: '2026-12-01',
      // The API Worker's name in backend/workers/api/wrangler.json.
      services: [
        {
          binding: 'WAITLIST',
          service: 'trainwise-api',
          entrypoint: 'Waitlist',
        },
      ],
    })
  )
  return getPlatformProxy<{ WAITLIST: WaitlistService }>({
    configPath,
    envFiles: [],
    persist: false,
    remoteBindings: false,
  })
}

export const env: { readonly WAITLIST: WaitlistService } = {
  WAITLIST: {
    join: async (email, token, ip, seasonLog) => {
      proxy ??= Promise.resolve().then(bindings)
      return (await proxy).env.WAITLIST.join(email, token, ip, seasonLog)
    },
  },
}
