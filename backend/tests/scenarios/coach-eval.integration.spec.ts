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
import { asOwner } from '@/tests/jobs'
import {
  addFakeClaude,
  FAKE_GATEWAY_TOKEN,
} from '@/tests/fake-intervals/claude'

const fakeClaude = new Hono()
addFakeClaude(fakeClaude)

let results: SituationResult[]
let unscored: Unscored[]
let ownerUrl: string

// Every situation rehearsed against the fake Claude, so a real run never spends on one that cannot be set up.
beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals'],
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  ;({ results, unscored } = await runEval(
    database,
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

  it('counts what each situation cost, and raises the effort once the Coach drafts a Proposal, from a Workout Option or a Scenario', () => {
    for (const { costMicros } of results) expect(costMicros).toBeGreaterThan(0)
    for (const key of ['moving a Workout', 'planning for a missed week'])
      expect(
        results
          .find((each) => each.key === key)
          ?.calls.map(({ effort }) => effort)
      ).toEqual(['low', 'low', 'high'])
  })

  it('drafts the Proposal of a Scenario the athlete asked for, with the what-if as its reason', async () => {
    const drafted = await asOwner(
      ownerUrl,
      `select reasons from planning.proposals where reasons @> '[{"code":"scenario"}]'`
    )
    expect(drafted.map(({ reasons }) => reasons[0].params.change)).toEqual([
      'miss-week',
    ])
  })
})
