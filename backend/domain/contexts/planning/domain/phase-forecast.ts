import type { Phase, PhaseKind, ResultRange } from '@/domain/engine'

import { weekOf } from './forecast'

/** How a Forecast moved: `held` when the change is inside the uncertainty of either range, so no gain or loss is claimed that the Forecast cannot show. */
export type ForecastMove = 'improved' | 'held' | 'slipped'

/** A week of a Forecast's history, as far as comparing it needs. */
interface KeptWeek {
  /** The week's Monday. */
  readonly weekOf: string
  readonly today: ResultRange | null
  readonly onTheDay: ResultRange | null
}

/** How the current Phase moved one Goal Event's Forecast. */
export interface PhaseForecast<W extends KeptWeek> {
  readonly kind: PhaseKind
  readonly startsOn: string
  /** Whether the Phase is built towards this Goal Event, its Anchor. */
  readonly anchor: boolean
  /** The Forecast as it stood when the Phase began, or as first kept in it; null with none kept before this week. */
  readonly since: W | null
  /** How each range moved since then; null when either has no range. */
  readonly today: ForecastMove | null
  readonly onTheDay: ForecastMove | null
}

/** A time is faster or slower only when each likely time falls outside the other's range. */
export const forecastMoveOf = (
  then: ResultRange,
  now: ResultRange
): ForecastMove =>
  then.likelySeconds > now.slowestSeconds &&
  now.likelySeconds < then.fastestSeconds
    ? 'improved'
    : then.likelySeconds < now.fastestSeconds &&
        now.likelySeconds > then.slowestSeconds
      ? 'slipped'
      : 'held'

const moveOf = (
  then: ResultRange | null,
  now: ResultRange | null
): ForecastMove | null =>
  then === null || now === null ? null : forecastMoveOf(then, now)

// The Goal Event a Phase is worked back from, or recovers from; a season with none has no Anchor.
const anchorOf = (phase: Phase): string | null => {
  const named = phase.reasons.find(
    ({ code }) => code === 'worked-back-from' || code === 'after-goal-event'
  )?.params.goalEvent
  return typeof named === 'string' ? named : null
}

/**
 * How the Phase holding `today` moved a Goal Event's Forecast, from the last
 * week kept before the Phase began to its latest, the last of `history`.
 * When nothing was kept before it, as for an Athlete who joined during it,
 * the first week kept in it stands in, whose `day` says so. Null outside
 * every Phase.
 */
export const phaseForecastOf = <W extends KeptWeek>(
  phases: readonly Phase[],
  today: string,
  goalEventId: string,
  history: readonly W[]
): PhaseForecast<W> | null => {
  const phase = phases.find(
    ({ startsOn, endsOn }) => startsOn <= today && today <= endsOn
  )
  if (phase === undefined) return null
  // History is kept by the week, and a Phase of a Draft approved mid-week begins mid-week.
  const first = weekOf(phase.startsOn)
  const now = history.at(-1)
  const earlier =
    now === undefined || now.weekOf < first
      ? []
      : history.filter((week) => week.weekOf < now.weekOf)
  const since =
    earlier.findLast((week) => week.weekOf < first) ??
    earlier.find((week) => week.weekOf >= first) ??
    null
  return {
    kind: phase.kind,
    startsOn: phase.startsOn,
    anchor: anchorOf(phase) === goalEventId,
    since,
    today: moveOf(since?.today ?? null, now?.today ?? null),
    onTheDay: moveOf(since?.onTheDay ?? null, now?.onTheDay ?? null),
  }
}
