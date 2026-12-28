/** Who counts as a beta tester. */
export type BetaTesters = 'nobody' | 'everyone before launch'

/**
 * When TrainWise opens to everyone, null until the owner names the day, such
 * as `new Date('2030-01-31T00:00:00Z')`. Beta testers use it free until then,
 * and joining the waitlist from then on earns no first year offer.
 */
export const LAUNCH_AT: Date | null = null

export const BETA_TESTERS: BetaTesters = 'nobody'

/** The two above, as a Worker reads them from its settings, where a test names its own. */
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
