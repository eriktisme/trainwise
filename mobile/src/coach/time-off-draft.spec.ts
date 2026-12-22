import type { Interruption } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { redraftOf, timeOffDraftView } from './time-off-draft'

const draft: Interruption = {
  id: '0193a1b2-0000-7000-8000-0000000000aa',
  type: 'gear',
  startsOn: '2027-02-08',
  endsOn: '2027-02-14',
  restriction: null,
  easeBack: false,
  stillPossible: ['running'],
}

const view = (facts: Partial<Parameters<typeof timeOffDraftView>[0]> = {}) =>
  timeOffDraftView({
    draft,
    today: '2027-02-08',
    answer: undefined,
    timeOff: [],
    ...facts,
  })

describe('time off the Coach drafted', () => {
  it('is added once it is on the phone, even from another phone, and over once its last day passed unadded', () => {
    expect(view().state).toBe('drafted')
    expect(view({ answer: 'declined' }).state).toBe('declined')
    expect(view({ timeOff: [{ id: draft.id }] })).toEqual({
      state: 'added',
      draftId: undefined,
    })
    expect(view({ today: '2027-02-15', answer: 'declined' }).state).toBe('over')
    expect(
      view({ today: '2027-02-15', answer: { added: { draftId: 'd' } } })
    ).toEqual({ state: 'added', draftId: 'd' })
  })
})

describe('the Draft adding time off asks for', () => {
  const asked = {
    name: 'draftSeasonPlan',
    payload: { id: 'd', startsOn: '2027-02-08' },
  }
  const redraft = (facts: Partial<Parameters<typeof redraftOf>[0]> = {}) =>
    redraftOf({
      draftId: 'd',
      waitingDraftId: undefined,
      versionIds: [],
      outbox: [{ ...asked, status: 'accepted' }],
      failure: null,
      ...facts,
    })

  it('waits until it comes, says why it has not, and is done once it is no longer the Draft that waits', () => {
    expect(redraft()).toBe('waiting')
    expect(redraft({ failure: 'offline' })).toBe('offline')
    expect(redraft({ failure: 'server' })).toBe('failed')
    expect(redraft({ outbox: [{ ...asked, status: 'refused' }] })).toBe(
      'refused'
    )
    expect(redraft({ waitingDraftId: 'd', versionIds: ['d'] })).toBe('arrived')
    expect(redraft({ waitingDraftId: 'e', versionIds: ['d', 'e'] })).toBe(
      'done'
    )
    expect(redraft({ outbox: [] })).toBe('done')
  })
})
