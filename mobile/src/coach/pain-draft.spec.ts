import { describe, expect, it } from 'vitest'

import { painDraftState } from './pain-draft'

const drafted = {
  painId: 'p1',
  askedAt: new Date(2026, 11, 14, 21, 30),
  today: '2026-12-14',
  answer: undefined,
  reportedIds: new Set<string>(),
}

describe('a Pain Report the Coach drafted', () => {
  it('waits for the tap on the day it was drafted, and can be declined then', () => {
    expect(painDraftState(drafted)).toBe('drafted')
    expect(painDraftState({ ...drafted, answer: 'declined' })).toBe('declined')
  })

  it('is reported once confirmed here, or once its report arrives from another phone, on any later day too', () => {
    const later = { ...drafted, today: '2026-12-20' }

    expect(painDraftState({ ...later, answer: 'reported' })).toBe('reported')
    expect(painDraftState({ ...later, reportedIds: new Set(['p1']) })).toBe(
      'reported'
    )
  })

  it('goes stale once the day changes, declined or not, so a report never says how it hurt yesterday', () => {
    const tomorrow = { ...drafted, today: '2026-12-15' }

    expect(painDraftState(tomorrow)).toBe('stale')
    expect(painDraftState({ ...tomorrow, answer: 'declined' })).toBe('stale')
  })
})
