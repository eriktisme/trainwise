import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

/*
 * Resolved by path because Node loads a vitest config before any workspace
 * resolver exists.
 */
const REQUIRE_DOCKER = fileURLToPath(
  new URL('./require-docker.ts', import.meta.url)
)

/*
 * Files run one at a time unless a package opts into lanes, giving each worker
 * its own test environment. Vitest applies VITEST_MAX_WORKERS after the
 * config, over fileParallelism, so a shell that exports it for another project
 * made two files start and reset the same environment at once.
 */
delete process.env.VITEST_MAX_WORKERS

export const integrationConfig = defineConfig({
  test: {
    include: ['src/**/*.integration.spec.ts'],
    exclude: ['**/node_modules/**'],
    globalSetup: [REQUIRE_DOCKER],
    /*
     * Takes the file's lane slot before any hook runs, with no time limit, so
     * waiting while another worktree's run holds every slot never counts
     * against the hookTimeout of the beforeAll that starts the environment.
     * Resolved from the project that runs the specs, which depends on dev-env.
     */
    setupFiles: ['@evandam93/dev-env/lane-slot'],
    fileParallelism: false,
    /*
     * A test that passes on its second try hides a fault in the code or the
     * test, so a flaky test fails the run, and is fixed or deleted that day.
     */
    retry: 0,
    hookTimeout: 180_000,
    testTimeout: 180_000,
  },
})

export default integrationConfig
