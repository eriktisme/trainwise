import { fileURLToPath } from 'node:url'

import { integrationConfig } from '@repo/config/vitest/integration'
import { defineConfig } from 'vitest/config'

/*
 * Each Vitest worker runs its files in its own test environment, a lane, so
 * files run side by side without sharing data. Each running file holds one of
 * the machine's lane slots, so a run waits rather than overload the machine.
 */
const LANES = Number(process.env.INTEGRATION_LANES ?? '2')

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
    // After the lane slot is held, so the budget's clock never counts the wait for one.
    setupFiles: [
      ...[integrationConfig.test?.setupFiles ?? []].flat(),
      scenario('budget.ts'),
    ],
    // budget.ts's afterAll runs after every hook of the spec only in this order.
    sequence: { hooks: 'stack' },
    fileParallelism: true,
    maxWorkers: LANES,
  },
})
