/** The kind of build, which every event carries, so the owner's own testing can be left out of a count. */
export type Build = 'development' | 'release'

/**
 * Whether product events go to PostHog: only once the Athlete tapped Allow,
 * and TrainWise itself has that answer, so an Allow given offline sends
 * nothing until it arrives, while a later Don't allow stops them at once.
 * No answer means no, in every build. A Synthetic Athlete sends nothing.
 */
export const sendsProductEvents = ({
  allowed,
  confirmed,
  real,
}: {
  /** The Athlete's latest answer on this phone, sent or not. */
  readonly allowed: boolean
  /** The answer TrainWise last confirmed. */
  readonly confirmed: boolean
  readonly real: boolean
}): boolean => real && allowed && confirmed
