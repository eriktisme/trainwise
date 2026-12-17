import { unitConfig } from '@repo/config/vitest/unit'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    ...unitConfig.test,
    include: ['{deploy,domain,workers,tests}/**/*.spec.ts'],
  },
})
