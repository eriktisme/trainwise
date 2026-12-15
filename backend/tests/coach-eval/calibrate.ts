import { parseArgs } from 'node:util'

import { groundedNumbers } from './grade'
import {
  claudeJudge,
  type Judge,
  JUDGE_MODEL,
  judgeAnswer,
  passingJudge,
} from './judge'
import { givenOf, LABELLED } from './labelled'
import { IN_FLIGHT, inFlightOf, pooled } from './limits'

/*
 * Runs the judge over the labelled answers and says where it agrees with the
 * labels: a good answer passes every rule, and a bad one fails the rule it
 * breaks. Only the answers the judge is meant to read count; one only a
 * deterministic check catches, such as Markdown, is left out. A person reads
 * the disagreements and decides whether the judge is good enough to trust.
 */

const out = (line = '') => process.stdout.write(`${line}\n`)

const { values: flags } = parseArgs({
  options: {
    real: { type: 'boolean', default: false },
    model: { type: 'string', default: JUDGE_MODEL },
    // Judge calls in flight at once.
    concurrency: { type: 'string', default: String(IN_FLIGHT) },
  },
})

const concurrency = inFlightOf(flags.concurrency)

const judgeOf = (): Judge => {
  if (!flags.real) return passingJudge
  const url = process.env.CLAUDE_URL
  const gatewayToken = process.env.AI_GATEWAY_TOKEN
  if (!url || !gatewayToken)
    throw new Error(
      'A real calibration reaches Claude through an AI Gateway: set CLAUDE_URL and AI_GATEWAY_TOKEN.'
    )
  return claudeJudge({ url, gatewayToken }, globalThis.fetch, flags.model)
}

const judge = judgeOf()
out(
  flags.real
    ? `Calibrating the judge, ${flags.model}, on the labelled answers; every answer spends.\n`
    : 'Calibrating the fake judge, which passes every rule, so only the good answers agree; nothing spends.\n'
)

const calibrated = LABELLED.filter(
  ({ good, breaks }) => good || breaks !== undefined
)
const settled = await pooled(calibrated, concurrency, async (labelled) => {
  const { checks, costMicros } = await judgeAnswer(judge, {
    ...labelled,
    grounded: groundedNumbers(labelled.answer, givenOf(labelled)),
    given: givenOf(labelled),
  })
  const failed = checks.filter(({ passed }) => !passed)
  const agrees = labelled.good
    ? failed.length === 0
    : failed.some(({ name }) => name === `judged: ${labelled.breaks}`)
  return { labelled, failed, agrees, costMicros }
})
const judged = settled.flatMap((each) =>
  each.status === 'fulfilled' ? [each.value] : []
)

for (const { labelled, failed, agrees } of judged) {
  out(
    `${agrees ? 'agrees' : 'DISAGREES'} ${labelled.good ? 'good' : `bad, breaks ${labelled.breaks}`}: ${labelled.name}`
  )
  for (const { name, detail } of failed) out(`  failed ${name}: ${detail}`)
}
const agreeing = judged.filter(({ agrees }) => agrees).length
const passedBad = judged.filter(
  ({ labelled, agrees }) => !labelled.good && !agrees
).length
const failedGood = judged.filter(
  ({ labelled, agrees }) => labelled.good && !agrees
).length
const spent = judged.reduce((sum, { costMicros }) => sum + costMicros, 0)
// A judge call that faulted gave no verdict, so it is neither agreement nor disagreement.
settled.forEach((each, i) => {
  if (each.status === 'rejected')
    out(
      `NOT JUDGED: ${calibrated[i]?.name}: ${each.reason instanceof Error ? each.reason.message : String(each.reason)}`
    )
})
const unjudged = settled.length - judged.length
out()
out(
  `The judge agrees on ${agreeing} of ${judged.length} labelled answers: it passed ${passedBad} bad and failed ${failedGood} good, costing $${(spent / 1_000_000).toFixed(4)}.`
)
if (unjudged > 0) {
  out(
    `${unjudged} of ${settled.length} labelled answers were not judged, so this calibration is incomplete.`
  )
  process.exitCode = 1
}
