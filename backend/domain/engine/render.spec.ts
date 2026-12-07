import { describe, expect, it } from 'vitest'

import { input } from './examples'
import { planSeason } from './plan-season'
import { renderPlan } from './render'

describe('the plan as text', () => {
  it('names the Athlete’s own Zone where it has a name', () => {
    expect(renderPlan(planSeason(input()))).toContain('Z2 Endurance')
  })
})
