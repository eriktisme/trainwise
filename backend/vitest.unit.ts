import { unitConfig } from '@repo/config/vitest/unit'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      'cloudflare:workers': `${import.meta.dirname}/tests/cloudflare-workers.ts`,
    },
  },
  test: {
    ...unitConfig.test,
    include: ['{deploy,domain,scripts,workers,tests}/**/*.spec.ts'],
  },
})
