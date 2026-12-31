import { UpdatePage } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import type { ThresholdProposal } from '@/domain/contexts/planning'

import { thresholdProposalsForPhone } from './threshold-proposals'

const ATHLETE = '0193a5d0-0000-7000-8000-000000000001'

const proposal = (id: string, current: number | null): ThresholdProposal => ({
  id,
  sport: 'cycling',
  measure: 'power',
  current,
  likely: 285,
  confidence: 'high',
  evidence: [
    {
      activityId: '0193a5d0-0000-7000-8000-000000000002',
      on: '2027-02-24',
      estimate: 285,
      test: true,
    },
  ],
  zones: [{ name: 'Endurance', before: null, after: 214 }],
  workoutKeys: [],
})
const MOVED = '0193a5d0-0000-7000-8000-000000000003'
const FIRST = '0193a5d0-0000-7000-8000-000000000004'

describe('the Threshold Proposals an Update carries', () => {
  it('keep a first Threshold out of the field an older phone reads, which refuses one with no current value', () => {
    const sent = thresholdProposalsForPhone(
      [proposal(MOVED, 250), proposal(FIRST, null)],
      ATHLETE
    )

    expect(sent.thresholdProposals.map(({ id }) => id)).toEqual([MOVED])
    expect(sent.firstThresholdProposals.map(({ id }) => id)).toEqual([FIRST])
    expect(
      UpdatePage.shape.firstThresholdProposals.parse(
        sent.firstThresholdProposals
      )
    ).toHaveLength(1)
  })
})
