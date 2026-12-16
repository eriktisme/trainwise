import { likelyThresholds, type ThresholdsInput } from '@/domain/engine'

import frozen from './inputs/thresholds.json'

/*
 * The last six weeks of Synthetic Athletes as the engine sees them, frozen
 * as data: `rising` gets 8% faster and stronger over the season while its
 * Thresholds stay as set, `one-good-day` is the steady two-event Athlete with
 * one ride far above the rest, and `novice-drifting` and
 * `two-event-drifting` are the runs before their seasons, whose heart rate
 * drifts up through long even efforts at a threshold heart rate of 176 and
 * 174, neither a multiple of 5.
 */
const SCENARIOS = frozen as Readonly<Record<string, ThresholdsInput>>

/** Each scenario's likely Thresholds, as text, for the golden file. */
export const renderThresholdCases = (): string =>
  Object.entries(SCENARIOS)
    .map(([key, input]) => {
      const lines = likelyThresholds(input).flatMap((likely) => [
        `${likely.sport} ${likely.measure}: ${likely.current} to ${likely.likely}, ${likely.confidence}`,
        ...likely.evidence.map(
          ({ on, estimate }) => `  shown on ${on} by ${estimate}`
        ),
        ...likely.zones.map(
          ({ name, before, after }) =>
            `  zone ${name ?? 'unnamed'} up to ${before ?? 'no ceiling'} becomes ${after ?? 'no ceiling'}`
        ),
      ])
      return [
        key,
        ...(lines.length === 0 ? ['  no Threshold moved'] : lines),
      ].join('\n')
    })
    .join('\n\n') + '\n'
