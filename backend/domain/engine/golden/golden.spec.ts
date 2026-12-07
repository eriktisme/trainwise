import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { ENGINE_VERSION, planSeason, renderPlan } from '@/domain/engine'

import fingerprints from './fingerprints.json'
import { SCENARIOS } from './scenarios'

const rendered = Object.entries(SCENARIOS).map(
  ([key, scenario]) => [key, renderPlan(planSeason(scenario))] as const
)

/*
 * A changed decision fails here until a reviewer approves it: run the specs
 * with -u, read the diff of the plan files, and bump ENGINE_VERSION.
 */
describe('the golden scenarios', () => {
  it.each(rendered)('plans the %s season as approved', async (key, plan) => {
    await expect(plan).toMatchFileSnapshot(`./plans/${key}.txt`)
  })

  it('pairs every approved set of plans with its own engine version', () => {
    const hash = createHash('sha256')
    for (const [key, plan] of rendered) hash.update(`${key}\n${plan}`)

    expect({ [ENGINE_VERSION]: hash.digest('hex') }).toEqual({
      [ENGINE_VERSION]: (fingerprints as Record<string, string>)[
        ENGINE_VERSION
      ],
    })
  })
})
