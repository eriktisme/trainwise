import { describe, expect, it } from 'vitest'

import { painDraftView, supersededDrafts } from './pain-draft'

const draft = {
  id: 'p1',
  area: 'knee',
  severity: 'moderate',
  changesMovement: false,
} as const

const drafted = {
  draft,
  askedAt: new Date(2026, 11, 14, 21, 30),
  today: '2026-12-14',
  answer: undefined,
  reports: [],
  superseded: false,
}

const sent = {
  sent: { area: 'knee', severity: 'moderate', changesMovement: false },
} as const

const turn = (id: string, askedAt: Date) => ({
  askedAt,
  painDrafts: [{ ...draft, id }],
})

describe('a Pain Report the Coach drafted', () => {
  it('waits for the tap on the day it was drafted, and can be declined then', () => {
    expect(painDraftView(drafted).state).toBe('drafted')
    expect(painDraftView({ ...drafted, answer: 'declined' }).state).toBe(
      'declined'
    )
  })

  it('names what was kept once reported, here or from another phone, on any later day too', () => {
    const later = { ...drafted, today: '2026-12-20' }
    const changed = {
      ...draft,
      severity: 'severe',
      reportedOn: '2026-12-14',
    } as const

    expect(painDraftView({ ...later, answer: sent }).state).toBe('reported')
    const view = painDraftView({ ...later, reports: [changed] })
    expect(view.state === 'reported' && view.line).toContain('severe')
  })

  it('tells the Athlete when another phone’s report of the same pain was kept instead of theirs', () => {
    const kept = { ...draft, reportedOn: '2026-12-14' }
    const worse = { sent: { ...sent.sent, severity: 'severe' } } as const

    const view = painDraftView({ ...drafted, answer: worse, reports: [kept] })
    const same = painDraftView({ ...drafted, answer: sent, reports: [kept] })

    expect(view.state === 'reported' && view.line).not.toBe(
      same.state === 'reported' && same.line
    )
    expect(view.state === 'reported' && view.line).toContain('moderate')
  })

  it('goes stale once the day changes, declined or not, so a report never says how it hurt yesterday', () => {
    const tomorrow = { ...drafted, today: '2026-12-15' }

    expect(painDraftView(tomorrow).state).toBe('stale')
    expect(painDraftView({ ...tomorrow, answer: 'declined' }).state).toBe(
      'stale'
    )
  })

  it('keeps the stop advice in sight when declined or stale, with the emergency line for the chest', () => {
    const chest = { ...drafted, draft: { ...draft, area: 'chest' } } as const
    const severe = {
      ...drafted,
      draft: { ...draft, severity: 'severe' },
    } as const

    const declined = painDraftView({ ...chest, answer: 'declined' })
    const stale = painDraftView({ ...severe, today: '2026-12-15' })
    const mild = painDraftView({ ...drafted, answer: 'declined' })

    expect(declined).toMatchObject({ stop: { stop: true } })
    expect(declined.state === 'declined' && declined.stop?.urgent).toBeTruthy()
    expect(stale).toMatchObject({ state: 'stale', stop: { stop: true } })
    expect(mild).not.toHaveProperty('stop')
  })

  it('stands aside for a newer draft that day, so one pain is reported once', () => {
    const superseded = supersededDrafts([
      turn('yesterday', new Date(2026, 11, 13, 9)),
      turn('morning', new Date(2026, 11, 14, 9)),
      turn('evening', new Date(2026, 11, 14, 20)),
    ])

    expect([...superseded]).toEqual(['morning'])
    expect(painDraftView({ ...drafted, superseded: true }).state).toBe(
      'superseded'
    )
    expect(
      painDraftView({ ...drafted, superseded: true, answer: sent }).state
    ).toBe('reported')
  })
})
