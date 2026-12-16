import type { TrackingChoice } from '@repo/contracts'

/** The kind of build, which every event carries, so the owner's own testing can be left out of a count. */
export type Build = 'development' | 'release'

/** The iPhone's Allow Apps to Request to Track setting for TrainWise, as iOS reports it without asking. */
export type Tracking = TrackingChoice

/**
 * Whether product events go to PostHog. A release build sends them unless
 * the Athlete has turned tracking off for TrainWise, or a parent or profile
 * has, which iOS reports as denied too; the app never asks. A development
 * build, which only the owner has and which reaches production, always does.
 * A Synthetic Athlete sends nothing either way.
 */
export const sendsProductEvents = ({
  build,
  tracking,
  real,
}: {
  readonly build: Build
  readonly tracking: Tracking
  readonly real: boolean
}): boolean => real && (build === 'development' || tracking !== 'denied')
