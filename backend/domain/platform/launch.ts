import { isoInstant } from './time-zone'

/** Who counts as a beta tester. */
export type BetaTesters = 'nobody' | 'everyone before launch'

/**
 * When TrainWise opens to everyone. Beta testers use it free until then, and
 * joining the waitlist from then on earns no first year offer.
 */
// Provisional: moving it, either way, moves the end of every beta tester's access with it.
export const LAUNCH_AT = new Date('2027-03-31T00:00:00Z')

export const BETA_TESTERS: BetaTesters = 'everyone before launch'

/** The two above as the settings of every Worker that asks who has access. */
export const LAUNCH_SETTINGS = {
  LAUNCH_AT: isoInstant(LAUNCH_AT),
  BETA_TESTERS,
}

/** Those settings as a Worker reads them, where a test names its own. */
export interface LaunchSettings {
  readonly launchAt: Date | null
  readonly betaTesters: string
}

export const launchSettingsOf = (env: {
  readonly LAUNCH_AT: string
  readonly BETA_TESTERS: string
}): LaunchSettings => ({
  launchAt: env.LAUNCH_AT === '' ? null : new Date(env.LAUNCH_AT),
  betaTesters: env.BETA_TESTERS,
})

/** Until when an Athlete using TrainWise at `now` does so free as a beta tester, or undefined for one who does not. */
export const betaEndsAt = (
  { launchAt, betaTesters }: LaunchSettings,
  now: Date
): Date | undefined =>
  betaTesters === 'everyone before launch' &&
  launchAt !== null &&
  now < launchAt
    ? launchAt
    : undefined
