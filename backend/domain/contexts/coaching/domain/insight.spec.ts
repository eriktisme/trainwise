import { describe, expect, it } from 'vitest'

import type { InsightKind, WinKind } from '@/domain/engine'

import { type Insight, insightChanges, toneOf } from './insight'
import { preparesFor } from './prepare'

const TODAY = '2027-03-10'
const offered = { kind: 'proposal' as const, id: 'easier-day' }
const low = {
  kind: 'low-readiness-mornings' as const,
  subject: 'readiness',
  reason: { code: 'low-mornings-in-a-row' as const, params: { days: 3 } },
}
const kept = (passedOn: string | null): Insight => ({
  ...low,
  id: 'kept',
  suggests: offered,
  raisedOn: '2027-03-01',
  passedOn,
})
const changes = (insight: Insight, waiting: string[]) =>
  insightChanges(
    TODAY,
    [{ ...low, suggests: null }],
    [insight],
    new Set(waiting),
    () => 'new'
  )

describe("an Insight's suggestion", () => {
  it('stays while what it points at still waits', () => {
    expect(changes(kept(null), ['easier-day'])).toEqual([])
  })

  it('goes once what it points at is answered, whether it stayed open or came back', () => {
    expect(changes(kept(null), [])).toEqual([
      { change: 'suggest', id: 'kept', suggests: null },
    ])
    expect(changes(kept('2027-03-08'), [])).toEqual([
      { change: 'reopen', id: 'kept', suggests: null },
    ])
  })
})

describe('a Win', () => {
  const wins: WinKind[] = [
    'threshold-up',
    'forecast-reached-target',
    'forecast-narrowed',
    'milestone-reached',
    'phase-completed',
    'new-best',
  ]

  it('notifies only when it is a big one, as every warning does', () => {
    expect(wins.filter((kind) => toneOf(kind).notifies)).toEqual([
      'threshold-up',
      'forecast-reached-target',
      'phase-completed',
    ])
    expect(toneOf('fatigue-rising')).toEqual({ win: false, notifies: true })
  })

  it('never has the Coach prepare a Proposal', () => {
    const raised = (kind: InsightKind) =>
      preparesFor({
        change: 'raise',
        insight: { ...kept(null), kind, suggests: null },
      })
    expect(wins.map(raised)).toEqual(wins.map(() => null))
    expect(raised('fatigue-rising')).not.toBeNull()
  })
})
