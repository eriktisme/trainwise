import { startTestEnvironment } from '@evandam93/dev-env'
import { Hono } from 'hono'
import { beforeAll, describe, expect, it } from 'vitest'

import {
  runEval,
  type SituationResult,
  type Unscored,
} from '@/tests/coach-eval/run'
import { SITUATIONS } from '@/tests/coach-eval/situations'
import { migratedDatabase } from '@/tests/database'
import {
  addFakeClaude,
  FAKE_GATEWAY_TOKEN,
} from '@/tests/fake-intervals/claude'

const fakeClaude = new Hono()
addFakeClaude(fakeClaude)

let results: SituationResult[]
let unscored: Unscored[]

// Every situation rehearsed against the fake Claude, so a real run never spends on one that cannot be set up.
beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
  })
  ;({ results, unscored } = await runEval(
    await migratedDatabase(environment),
    {
      real: false,
      settings: {
        url: 'http://gateway.test/anthropic',
        gatewayToken: FAKE_GATEWAY_TOKEN,
      },
      fetch: async (url, init) =>
        fakeClaude.request(
          (url as string).replace('http://gateway.test', ''),
          init
        ),
    },
    {
      situations: [
        ...SITUATIONS,
        {
          key: 'one that cannot be set up',
          athlete: 'rising',
          expects: { tools: [], drafts: false },
          ask: () => {
            throw new Error('No Workout fits today.')
          },
        },
      ],
    }
  ))
})

describe('the Coach eval, rehearsed', () => {
  it('sets up every situation from the Synthetic Athletes, and a good answer to each scores full marks', () => {
    expect(results).toHaveLength(SITUATIONS.length)
    expect(
      results.map(({ key, score, checks }) => ({
        key,
        score,
        failed: checks.filter(({ passed }) => !passed),
      }))
    ).toEqual(results.map(({ key }) => ({ key, score: 1, failed: [] })))
  })

  it('reports no fault when the Coach calls several tools at once', () => {
    expect(results.flatMap(({ faults }) => faults)).toEqual([])
  })

  it('scores the others when one situation cannot be set up, and says which', () => {
    expect(unscored).toEqual([
      { key: 'one that cannot be set up', why: 'No Workout fits today.' },
    ])
  })

  it('counts what each situation cost, and raises the effort once the Coach drafts a Proposal', () => {
    for (const { costMicros } of results) expect(costMicros).toBeGreaterThan(0)
    const moving = results.find(({ key }) => key === 'moving a Workout')
    expect(moving?.calls.map(({ effort }) => effort)).toEqual([
      'low',
      'low',
      'high',
    ])
  })
})
