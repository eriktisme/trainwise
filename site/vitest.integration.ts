import { integrationConfig } from '@repo/config/vitest/integration'
import { defineConfig } from 'vitest/config'

// Such as 2/4: CI splits the files across runners, and a shard left with none passes.
const SHARD = process.env.INTEGRATION_SHARD

export default defineConfig({
  test: {
    ...integrationConfig.test,
    globalSetup: [
      ...[integrationConfig.test?.globalSetup ?? []].flat(),
      './reset-lanes.ts',
    ],
    ...(SHARD === undefined ? {} : { shard: SHARD, passWithNoTests: true }),
  },
})
