import { describe, expect, it } from 'vitest'

import { conditionAt } from './condition'

describe('the Coach’s Fitness and Fatigue', () => {
  it('counts an evening Activity on the day it was where the Athlete lives, not the UTC day', () => {
    // 21:00 on Wednesday 9 December in New York, already Thursday in UTC.
    const evening = {
      startedAt: new Date('2026-12-10T02:00:00Z'),
      trainingLoad: 70,
    }

    const condition = conditionAt(
      [evening],
      new Date('2026-12-10T03:00:00Z'),
      'America/New_York'
    )

    expect(condition?.fatigue).toBeGreaterThan(0)
  })
})
