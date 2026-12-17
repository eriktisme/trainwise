import { fileURLToPath } from 'node:url'

import { integrationConfig } from '@repo/config/vitest/integration'
import { defineConfig } from 'vitest/config'
import type { TestUserConfig } from 'vitest/node'

/*
 * Each Vitest worker runs its files in its own test environment, a lane, so
 * files run side by side without sharing data. Each running file holds one of
 * the machine's lane slots, so a run waits rather than overload the machine.
 */
const LANES = Number(process.env.INTEGRATION_LANES ?? '2')

// Such as 2/4: CI splits the files across runners, each running its own share.
const SHARD = process.env.INTEGRATION_SHARD

/*
 * Vitest reads its command line options from here too, though InlineConfig
 * leaves them out, which is how a shard reaches the specs dev-env affected
 * passes it without a flag. A pull request may reach fewer specs than there
 * are shards, so a shard left with none passes.
 */
const sharding: Pick<TestUserConfig, 'shard' | 'passWithNoTests'> =
  SHARD === undefined ? {} : { shard: SHARD, passWithNoTests: true }

const scenario = (file: string): string =>
  fileURLToPath(new URL(`./tests/scenarios/${file}`, import.meta.url))

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    ...integrationConfig.test,
    include: ['{domain,workers,tests}/**/*.integration.spec.ts'],
    globalSetup: [
      ...[integrationConfig.test?.globalSetup ?? []].flat(),
      scenario('lanes.ts'),
    ],
    setupFiles: [
      ...[integrationConfig.test?.setupFiles ?? []].flat(),
      scenario('budget.ts'),
      scenario('worker-logs.ts'),
    ],
    // budget.ts's afterAll must run after the spec's own.
    sequence: { hooks: 'stack' },
    fileParallelism: true,
    maxWorkers: LANES,
    ...sharding,
  },
})
