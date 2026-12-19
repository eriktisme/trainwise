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
const FROZEN = frozen as Readonly<Record<string, ThresholdsInput>>

// `one-good-day-tested` is the same Athlete with that ride a hard Threshold Test, at 168 beats a minute against a threshold of 167, which moves the Threshold alone.
const tested = (input: ThresholdsInput): ThresholdsInput => {
  const [best] = input.activities.toSorted(
    (a, b) => (b.best20MinutePower ?? 0) - (a.best20MinutePower ?? 0)
  )
  return {
    ...input,
    activities: input.activities.map((each) =>
      each === best
        ? { ...each, thresholdTest: { metersPerSecond: null, heartRate: 168 } }
        : each
    ),
  }
}

const SCENARIOS: Readonly<Record<string, ThresholdsInput>> = {
  ...FROZEN,
  ...(FROZEN['one-good-day'] === undefined
    ? {}
    : { 'one-good-day-tested': tested(FROZEN['one-good-day']) }),
}

/** Each scenario's likely Thresholds, as text, for the golden file. */
export const renderThresholdCases = (): string =>
  Object.entries(SCENARIOS)
    .map(([key, input]) => {
      const lines = likelyThresholds(input).flatMap((likely) => [
        `${likely.sport} ${likely.measure}: ${likely.current} to ${likely.likely}, ${likely.confidence}`,
        ...likely.evidence.map(
          ({ on, estimate, test }) =>
            `  shown on ${on} by ${estimate}${test === true ? ', a Threshold Test' : ''}`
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
