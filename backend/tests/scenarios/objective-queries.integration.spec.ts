import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { grafanaObjectives, LOGS_DATASOURCE } from '@/deploy/objectives'
import { lokiOf } from '@/tests/objectives'

let environment: TestEnvironment

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['intervals', 'jobs', 'api', 'console'],
  })
})

// Every LogQL query the deploy puts in Grafana, as it puts it there.
const deployedQueries = grafanaObjectives().ruleGroups.flatMap(({ rules }) =>
  rules.flatMap((rule) =>
    (rule.data as { datasourceUid: string; model: { expr: string } }[])
      .filter(({ datasourceUid }) => datasourceUid === LOGS_DATASOURCE)
      .map(({ model }) => model.expr)
  )
)

describe("the objectives' rules in Grafana", () => {
  it('run every query on Loki without an error, as a recording rule that Loki cannot parse records nothing', async () => {
    const loki = lokiOf(environment)
    const refused = await Promise.all(
      deployedQueries.map(async (query) => {
        const url = new URL('/loki/api/v1/query', loki)
        url.searchParams.set('query', query)
        const response = await fetch(url)
        return response.ok ? [] : [`${await response.text()}: ${query}`]
      })
    )

    expect(deployedQueries).not.toHaveLength(0)
    expect(refused.flat()).toEqual([])
  })
})
