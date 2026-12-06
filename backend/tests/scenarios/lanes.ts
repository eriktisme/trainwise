import { resetTestEnvironments } from '@evandam93/dev-env'

/* Files leave their lane running for the next file, so the run removes every lane once it ends. */
export default function lanes(): () => Promise<void> {
  return () => resetTestEnvironments({ target: 'backend' })
}
