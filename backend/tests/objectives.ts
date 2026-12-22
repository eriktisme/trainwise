import { randomUUID } from 'node:crypto'

import type { TestEnvironment } from '@evandam93/dev-env'

import { OBJECTIVES, queriesOf } from '@/deploy/objectives'
import { PATIENCE_MS } from '@/tests/jobs'
import type { LogLine } from '@/tests/logs'

// Wide enough for every line a spec file writes, so a query counts all it was given.
const RANGE = '1h'
const WINDOW = { range: RANGE }

export const lokiOf = (environment: TestEnvironment): string => {
  const address = environment.services.loki?.address
  if (address === undefined) throw new Error('Loki is not running.')
  return `http://${address}`
}

const valueOf = async (loki: string, query: string): Promise<number> => {
  const url = new URL('/loki/api/v1/query', loki)
  url.searchParams.set('query', query)
  const response = await fetch(url)
  if (!response.ok)
    throw new Error(
      `Loki answered ${response.status}: ${await response.text()}`
    )
  const { data } = (await response.json()) as {
    data: { result: { value: [number, string] }[] }
  }
  return Number(data.result.at(0)?.value[1] ?? 0)
}

/*
 * Sends Worker log lines to the local Loki, as Cloudflare's export sends them
 * to Grafana Cloud, under a label of their own, and counts them with the
 * objective's own queries, the ones its recording and alert rules run.
 */
export const countedBy = async (
  environment: TestEnvironment,
  objectiveId: string,
  lines: readonly LogLine[]
): Promise<{ good: number; bad: number }> => {
  const objective = OBJECTIVES.find(({ id }) => id === objectiveId)
  if (objective === undefined) throw new Error(`No objective ${objectiveId}.`)
  const loki = lokiOf(environment)
  const run = randomUUID()
  const pushed = await fetch(new URL('/loki/api/v1/push', loki), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      streams: [
        {
          stream: { service_name: 'trainwise', run },
          values: lines.map((line) => [
            `${Date.parse(String(line.time))}000000`,
            JSON.stringify(line),
          ]),
        },
      ],
    }),
  })
  if (!pushed.ok)
    throw new Error(`Loki refused the lines: ${await pushed.text()}`)
  const stream = `{service_name=~".+", run="${run}"}`
  const deadline = performance.now() + PATIENCE_MS
  while (
    (await valueOf(loki, `sum(count_over_time(${stream} [${RANGE}]))`)) <
    lines.length
  ) {
    if (performance.now() > deadline)
      throw new Error('Loki never held every line it was sent.')
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  const queries = queriesOf(objective, stream)
  return {
    good: await valueOf(loki, queries.good(WINDOW)),
    bad: await valueOf(loki, queries.bad(WINDOW)),
  }
}
