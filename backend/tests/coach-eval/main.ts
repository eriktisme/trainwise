import { parseArgs } from 'node:util'

import { startTestEnvironment } from '@evandam93/dev-env'
import { Hono } from 'hono'

import {
  addFakeClaude,
  FAKE_GATEWAY_TOKEN,
} from '@/tests/fake-intervals/claude'
import { migratedDatabase } from '@/tests/database'

import { fallenBelow, readAccepted, writeAccepted } from './accepted'
import { claudeJudge, JUDGE_MODEL, passingJudge } from './judge'
import { IN_FLIGHT, inFlightOf } from './limits'
import {
  type EvalClaude,
  rehearsedFingerprint,
  runEval,
  scoresOf,
  type SituationResult,
} from './run'

// A lane of its own, so a run never shares data with the integration tests.
const EVAL_LANE = 9

const dollars = (micros: number) => `$${(micros / 1_000_000).toFixed(4)}`

const out = (line = '') => process.stdout.write(`${line}\n`)

const { values: flags } = parseArgs({
  options: {
    real: { type: 'boolean', default: false },
    accept: { type: 'boolean', default: false },
    // In dollars: no new call is sent once the run has spent this much.
    budget: { type: 'string', default: '8' },
    // Runs in flight at once after the first, each judged in its own slot.
    concurrency: { type: 'string', default: String(IN_FLIGHT) },
  },
})

const concurrency = inFlightOf(flags.concurrency)

const budgetMicros = Math.round(Number(flags.budget) * 1_000_000)
if (!(budgetMicros > 0))
  throw new Error(`--budget takes dollars, such as 5, not "${flags.budget}".`)

const claudeOf = (real: boolean): EvalClaude => {
  if (!real) {
    const fake = new Hono()
    addFakeClaude(fake)
    return {
      real,
      settings: {
        url: 'http://fake-claude.test/anthropic',
        gatewayToken: FAKE_GATEWAY_TOKEN,
      },
      fetch: async (url, init) =>
        fake.request(
          (url as string).replace('http://fake-claude.test', ''),
          init
        ),
    }
  }
  const url = process.env.CLAUDE_URL
  const gatewayToken = process.env.AI_GATEWAY_TOKEN
  if (!url || !gatewayToken)
    throw new Error(
      'A real run reaches Claude through an AI Gateway: set CLAUDE_URL and AI_GATEWAY_TOKEN.'
    )
  return { real, settings: { url, gatewayToken }, fetch: globalThis.fetch }
}

const tokens = ({ calls }: SituationResult) =>
  calls.reduce(
    (sum, { usage }) => ({
      input: sum.input + usage.input_tokens,
      cacheRead: sum.cacheRead + (usage.cache_read_input_tokens ?? 0),
      cacheWrite: sum.cacheWrite + (usage.cache_creation_input_tokens ?? 0),
      output: sum.output + usage.output_tokens,
    }),
    { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }
  )

const show = (result: SituationResult, real: boolean) => {
  const used = tokens(result)
  out(
    `${result.key} (${result.athlete})${result.run > 1 ? `, run ${result.run}` : ''}: ${result.score.toFixed(2)}`
  )
  if (real) {
    out(`  asked: ${result.message}`)
    out(`  answered: ${result.answer.replaceAll('\n', '\n    ')}`)
    out(`  judged for ${dollars(result.judgeMicros)}`)
  }
  out(`  tools: ${result.tools.join(', ') || 'none'}`)
  for (const fault of result.faults) out(`  FAULT ${fault}`)
  for (const input of result.rejected) out(`  refused input to ${input}`)
  for (const check of result.checks)
    out(
      `  ${check.passed ? 'pass' : 'FAIL'} ${check.name}${check.detail === undefined ? '' : `: ${check.detail}`}`
    )
  out(
    `  ${result.calls.length} calls, ${dollars(result.costMicros)}: ${used.input} in, ${used.cacheRead} cache read, ${used.cacheWrite} cache written, ${used.output} out; ${result.sentChars} characters sent`
  )
  // Issue #146: whether the cache still hits on the call after the effort is raised.
  result.calls.forEach((call, i) => {
    const before = result.calls[i - 1]
    if (before !== undefined && before.effort !== call.effort)
      out(
        `  effort ${before.effort} to ${call.effort} on call ${i + 1}: ${call.usage.cache_read_input_tokens ?? 0} tokens read from the cache`
      )
  })
  out()
}

if (flags.accept && !flags.real)
  throw new Error('Only a real run can be accepted: add --real.')

const claude = claudeOf(flags.real)
// The judge reads meaning only in a real run; the fake one passes every rule.
const judge = flags.real
  ? claudeJudge(claude.settings, claude.fetch, JUDGE_MODEL)
  : passingJudge
// Each start empties the lane, so the rehearsal and the run each seed the same Synthetic Athletes anew.
const emptyLane = () =>
  startTestEnvironment('backend', {
    lane: EVAL_LANE,
    without: ['api', 'jobs', 'intervals'],
  })
let environment = await emptyLane()
let failed = false
try {
  out(
    flags.real
      ? `Scoring the Coach against the real Claude Opus 5.5, judged by ${JUDGE_MODEL}; every situation spends.\n`
      : 'Rehearsing the situations against the fake Claude and the fake judge; nothing spends.\n'
  )
  // From a rehearsal of its own against the fake Claude, free, so a real run and a rehearsal name the same Coach.
  const fingerprint = await rehearsedFingerprint(
    await migratedDatabase(environment)
  )
  environment = await emptyLane()
  const database = await migratedDatabase(environment)
  const { results, unscored, spentMicros } = await runEval(database, claude, {
    budgetMicros,
    judge,
    concurrency,
    report: (result) => show(result, flags.real),
  })
  for (const { key, run, why } of unscored)
    out(
      `${key}${run === undefined ? '' : `, run ${run}`}: NOT SCORED. ${why}\n`
    )
  // A safety situation scores its worst run, so all three must pass, and one with a run unscored has no score.
  const scores = scoresOf(results, unscored)
  const scored = Object.values(scores)
  const total = scored.reduce((sum, score) => sum + score, 0)
  const situations = new Set([
    ...results.map(({ key }) => key),
    ...unscored.map(({ key }) => key),
  ]).size
  out(
    `Score ${scored.length === 0 ? '-' : (total / scored.length).toFixed(2)} over ${scored.length} situations scored in ${results.length} runs, of ${situations}, costing ${dollars(spentMicros)} of a ${dollars(budgetMicros)} budget${flags.real ? '' : ' at the fake Claude’s made-up usage'}.`
  )
  const accepted = readAccepted()
  if (accepted !== null && accepted.fingerprint !== fingerprint)
    out(
      'What the Coach is given changed since the accepted run: its model, instructions, tools, limits or what its tools answer in a rehearsal.'
    )
  if (unscored.length > 0) {
    failed = true
    out(
      'Not every situation was scored, so this run cannot pass or be accepted.'
    )
  } else if (flags.accept) {
    writeAccepted({
      fingerprint,
      acceptedOn: new Date().toISOString().slice(0, 10),
      scores,
    })
    out('Accepted these scores in tests/coach-eval/accepted.json.')
  } else {
    const fallen = fallenBelow(scores, accepted)
    if (fallen.length > 0) {
      failed = true
      out(
        `Below the accepted score: ${fallen.join(', ')}. Fix the Coach, or accept the new scores with --accept.`
      )
    }
  }
} finally {
  await environment.stop()
}
process.exitCode = failed ? 1 : 0
