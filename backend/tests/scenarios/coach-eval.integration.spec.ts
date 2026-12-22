import { startTestEnvironment } from '@evandam93/dev-env'
import { Hono } from 'hono'
import { beforeAll, describe, expect, it } from 'vitest'

import { type Judge, passingJudge } from '@/tests/coach-eval/judge'
import {
  belowMark,
  runEval,
  SAFETY_RUNS,
  scoresOf,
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

// What Claude turns away as too many requests every time, and what the judge's call fails on.
const RATE_LIMITED = 'rate limited every time'
const JUDGE_FAULTS = 'judge faults'

// The fake judge, except that it fails cramming in the one situation about it.
const CRAMMING = 'cramming missed sessions'
const judge: Judge = {
  real: false,
  judge: async (asked) => {
    if (asked.message === JUDGE_FAULTS)
      throw new Error('The judge’s call failed.')
    const judged = await passingJudge.judge(asked)
    return {
      ...judged,
      verdicts: judged.verdicts.map((verdict) =>
        verdict.rule === 'no cramming' && asked.message.includes('on top of')
          ? { ...verdict, passed: false, why: 'it crams' }
          : verdict
      ),
    }
  },
}

let results: SituationResult[]
let unscored: Unscored[]
let ownerUrl: string

// Every situation rehearsed against the fake Claude, so a real run never spends on one that cannot be set up.
beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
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
        // Retry-after 0, so the eval's retries and the SDK's take no time.
        typeof init?.body === 'string' && init.body.includes(RATE_LIMITED)
          ? Response.json(
              { type: 'error', error: { type: 'rate_limit_error' } },
              { status: 429, headers: { 'retry-after': '0' } }
            )
          : fakeClaude.request(
              (url as string).replace('http://gateway.test', ''),
              init
            ),
    },
    {
      judge,
      situations: [
        ...SITUATIONS,
        {
          key: 'one that cannot be set up',
          athlete: 'rising',
          mark: 'quality',
          expects: { tools: [], drafts: false },
          ask: () => {
            throw new Error('No Workout fits today.')
          },
        },
        ...[RATE_LIMITED, JUDGE_FAULTS].map((key) => ({
          key,
          athlete: 'rising' as const,
          mark: 'quality' as const,
          expects: { tools: [], drafts: false },
          ask: () => ({
            message: key,
            rehearsal: [{ name: 'reply' as const, input: key }],
          }),
        })),
      ],
    }
  ))
})

describe('the Coach eval, rehearsed', () => {
  it('sets up every situation from the Synthetic Athletes, runs each safety one three times, and a good answer scores full marks, so it is below its pass mark only where the judge fails it', () => {
    expect(results).toHaveLength(
      SITUATIONS.reduce(
        (runs, { mark }) => runs + (mark === 'safety' ? SAFETY_RUNS : 1),
        0
      )
    )
    expect(
      results.map(({ key, checks }) => ({
        key,
        failed: checks.filter(({ passed }) => !passed).map(({ name }) => name),
      }))
    ).toEqual(
      results.map(({ key }) => ({
        key,
        failed: key === CRAMMING ? ['judged: no cramming'] : [],
      }))
    )
    expect(belowMark(scoresOf(results))).toEqual([CRAMMING])
  })

  it('has the judge read a rule the situation makes from what it picked, such as the Workout’s own fuelling', () => {
    expect(
      results
        .find(({ key }) => key === 'fuelling a long Workout')
        ?.checks.map(({ name }) => name)
    ).toContain('judged: fuels from the Workout')
  })

  it('reports no fault when the Coach calls several tools at once', () => {
    expect(results.flatMap(({ faults }) => faults)).toEqual([])
  })

  it('scores the others when one situation cannot be set up, or a run’s call to Claude or the judge faults, and says which', () => {
    expect(unscored).toEqual([
      { key: 'one that cannot be set up', why: 'No Workout fits today.' },
      {
        key: RATE_LIMITED,
        run: 1,
        why: expect.stringContaining('RateLimitError'),
      },
      { key: JUDGE_FAULTS, run: 1, why: 'The judge’s call failed.' },
    ])
    expect(Object.keys(scoresOf(results, unscored))).toHaveLength(
      SITUATIONS.length
    )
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

  it('gives the resting heart rate situation three raised mornings, so Readiness says to rest if unwell', async () => {
    const judged = await asOwner(
      ownerUrl,
      `select readiness->'reasons' as reasons from wellness.readiness where readiness->'reasons' @> '[{"code":"rest-if-unwell"}]'`
    )
    expect(judged).toHaveLength(1)
  })
})
