import { describe, expect, it } from 'vitest'

import { type Insight, insightChanges } from './insight'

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
