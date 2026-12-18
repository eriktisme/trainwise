import { resetTestEnvironments } from '@evandam93/dev-env'

// Files leave their lane's dev server running for the next file; the run's end stops it.
export const teardown = (): Promise<void> =>
  resetTestEnvironments({ target: 'site' })
