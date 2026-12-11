import { fileURLToPath } from 'node:url'

import { unitConfig } from '@repo/config/vitest/unit'
import { defineConfig } from 'vitest/config'

/*
 * Logic only: pure TypeScript in `*.spec.ts`. Screens and components are
 * covered by the Maestro flows in maestro/, on a simulator.
 */
// A zone with clock changes, so the specs see the days a phone in Europe sees, whatever zone the machine is in.
process.env.TZ = 'Europe/Amsterdam'

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    ...unitConfig.test,
    include: ['src/**/*.spec.ts'],
    setupFiles: ['./vitest.hermes.ts'],
    passWithNoTests: true,
  },
})
