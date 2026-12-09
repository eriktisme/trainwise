/*
 * How a wait shows, so it never blinks and never dead-ends: nothing for the
 * first moment, since most answers come sooner; once shown, long enough to
 * read; and after a while, words that say it is taking longer than usual.
 */

/** Nothing shows before this, so a quick answer never flashes a loading state. */
export const SHOW_AFTER_MS = 300
/** Once shown, a loading state stays at least this long. */
export const SHOWN_FOR_MS = 500
/** After this, the wait says it is taking longer than usual. */
export const LONGER_AFTER_MS = 10_000

export type Stage = 'hidden' | 'shown' | 'taking longer'

/** What a wait remembers between readings. */
export interface WaitTrack {
  readonly startedAt: number | null
  readonly shownAt: number | null
}

export const NOT_WAITING: WaitTrack = { startedAt: null, shownAt: null }

export interface StageReading {
  readonly track: WaitTrack
  readonly stage: Stage
  /** When the stage next changes by itself, or null when only the wait ending changes it. */
  readonly nextAt: number | null
}

const shownStage = (startedAt: number, now: number): Stage =>
  now - startedAt >= LONGER_AFTER_MS ? 'taking longer' : 'shown'

/** Where a wait stands at `now`, given whether it is still waiting. */
export const stageOf = (
  track: WaitTrack,
  waiting: boolean,
  now: number
): StageReading => {
  if (waiting) {
    const startedAt = track.startedAt ?? now
    if (now - startedAt < SHOW_AFTER_MS)
      return {
        track: { startedAt, shownAt: null },
        stage: 'hidden',
        nextAt: startedAt + SHOW_AFTER_MS,
      }
    const stage = shownStage(startedAt, now)
    return {
      track: { startedAt, shownAt: track.shownAt ?? now },
      stage,
      nextAt: stage === 'shown' ? startedAt + LONGER_AFTER_MS : null,
    }
  }
  const { startedAt, shownAt } = track
  if (startedAt !== null && shownAt !== null && now - shownAt < SHOWN_FOR_MS)
    return {
      track,
      stage: shownStage(startedAt, now),
      nextAt: shownAt + SHOWN_FOR_MS,
    }
  return { track: NOT_WAITING, stage: 'hidden', nextAt: null }
}
