import { describe, expect, it } from 'vitest'

import {
  type ComingDaysFacts,
  comingDaysOf,
  NEW_DRAFT,
  problemsOf,
  reportedOf,
} from './report'

describe('the pain form', () => {
  it('says what is missing only once Tell TrainWise was pressed', () => {
    const draft = { ...NEW_DRAFT, area: 'knee' as const }

    expect(problemsOf(draft)).toEqual({})
    expect(reportedOf(draft)).toBeUndefined()
    expect(problemsOf({ ...draft, tried: true })).toEqual({
      severity: 'Choose how much it hurts',
      changesMovement: 'Choose whether it changes how you move',
    })
  })

  it('makes the report once every question is answered, no as much as yes', () => {
    expect(
      reportedOf({
        ...NEW_DRAFT,
        area: 'hip',
        severity: 'mild',
        changesMovement: false,
      })
    ).toEqual({ area: 'hip', severity: 'mild', changesMovement: false })
  })
})

const PAIN = '0190a000-0000-7000-8000-000000000001'

const facts = (overrides: Partial<ComingDaysFacts> = {}): ComingDaysFacts => ({
  painId: PAIN,
  proposals: [],
  outbox: [{ name: 'reportPain', payload: { id: PAIN }, status: 'waiting' }],
  failure: null,
  hasPlan: true,
  planStays: false,
  ...overrides,
})

const easing = (pain: string) => ({
  id: `proposal-for-${pain}`,
  reasons: [{ code: 'pain-eased', params: { pain } }],
})

describe('the coming days after reporting pain', () => {
  it('waits while the report is on its way, and says so with no signal', () => {
    expect(comingDaysOf(facts())).toEqual({ state: 'waiting' })
    expect(comingDaysOf(facts({ failure: 'offline' }))).toEqual({
      state: 'offline',
    })
  })

  it('promises no change to a plan that stays as it is, with signal or without', () => {
    for (const failure of [null, 'offline'])
      expect(comingDaysOf(facts({ planStays: true, failure }))).toEqual({
        state: 'nothing to change',
      })
  })

  it('waits too for pain sent as the answer "it hurt" to a question about an Activity', () => {
    const answered = {
      name: 'answerActivityQuestion',
      payload: { activityId: 'run', answer: 'it-hurt', pain: { id: PAIN } },
      status: 'waiting' as const,
    }

    expect(comingDaysOf(facts({ outbox: [answered] }))).toEqual({
      state: 'waiting',
    })
  })

  it('stops waiting once the Update that should bring it fails', () => {
    expect(comingDaysOf(facts({ failure: 'failed' }))).toEqual({
      state: 'failed',
    })
  })

  it('finds the Proposal that eases this report, not one for another', () => {
    expect(
      comingDaysOf(facts({ proposals: [easing('another'), easing(PAIN)] }))
    ).toEqual({ state: 'arrived', proposalId: `proposal-for-${PAIN}` })
    expect(comingDaysOf(facts({ proposals: [easing('another')] }))).toEqual({
      state: 'waiting',
    })
  })

  it('says nothing is coming once an Update brought no Proposal for it', () => {
    expect(comingDaysOf(facts({ outbox: [] }))).toEqual({
      state: 'nothing to change',
    })
    expect(comingDaysOf(facts({ outbox: [], hasPlan: false }))).toEqual({
      state: 'no plan',
    })
  })
})
