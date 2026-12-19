import { unitConfig } from '@repo/config/vitest/unit'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { ...unitConfig.test, setupFiles: ['./vitest.hermes.ts'] },
})
