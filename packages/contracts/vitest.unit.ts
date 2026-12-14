import { unitConfig } from '@repo/config/vitest/unit'
import { defineConfig } from 'vitest/config'

// A zone with clock changes, as the app's specs use, so a day reads as a phone in Europe reads it, whatever zone the machine is in.
process.env.TZ = 'Europe/Amsterdam'

export default defineConfig({
  test: { ...unitConfig.test, setupFiles: ['./vitest.hermes.ts'] },
})
