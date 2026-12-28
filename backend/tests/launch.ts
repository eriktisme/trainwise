import type { LaunchSettings } from '@/domain/platform/launch'

/** No launch day, as locally: nobody is a beta tester, and nothing is held back from who never subscribed. */
export const NO_LAUNCH: LaunchSettings = {
  launchAt: null,
  betaTesters: 'nobody',
}
