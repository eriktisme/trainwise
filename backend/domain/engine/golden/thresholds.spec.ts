import { describe, expect, it } from 'vitest'

import { likelyThresholds, type ThresholdsInput } from '@/domain/engine'

import frozen from './inputs/thresholds.json'

/*
 * The Synthetic Athletes' last six weeks as the engine sees them, frozen as
 * data: `rising` gets 8% faster and stronger over the season while its
 * Thresholds stay as set, and `one-good-day` is the steady two-event Athlete
 * with one ride far above the rest. A changed decision fails here until a
 * reviewer approves it: run the specs with -u and read the diff.
 */
const SCENARIOS = frozen as Readonly<Record<string, ThresholdsInput>>

const rendered = Object.entries(SCENARIOS)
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
    return [key, ...(lines.length === 0 ? ['  no Threshold moved'] : lines)]
  })
  .map((lines) => lines.join('\n'))
  .join('\n\n')

describe('the golden Thresholds', () => {
  it('spots a moved Threshold as approved', async () => {
    await expect(`${rendered}\n`).toMatchFileSnapshot('./thresholds.txt')
  })
})
