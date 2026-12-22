import { describe, expect, it } from 'vitest'

import {
  canEndToday,
  editTimeOff,
  newDraft,
  sportsToOffer,
  type TimeOffEdit,
  whyRefused,
} from './rules'

const after = (...edits: TimeOffEdit[]) =>
  edits.reduce(editTimeOff, newDraft('2027-03-02'))

describe('the form for time off', () => {
  it('cannot be saved before its kind is chosen', () => {
    expect(whyRefused(after())).toBe('no type')
    expect(whyRefused(after({ kind: 'type', type: 'holiday' }))).toBeUndefined()
  })

  it.each(['holiday', 'travel', 'busy', 'gear'] as const)(
    'gives %s no limits and no "until cleared", as TrainWise refuses both',
    (type) => {
      const draft = after(
        { kind: 'type', type: 'injury' },
        { kind: 'until cleared', on: true },
        { kind: 'restriction', restriction: 'no-running' },
        { kind: 'type', type }
      )

      expect(draft.restriction).toBeNull()
      expect(draft.endsOn).toBe('2027-03-02')
      expect(
        after({ kind: 'type', type }, { kind: 'until cleared', on: true })
      ).toMatchObject({ endsOn: '2027-03-02' })
      expect(whyRefused({ ...draft, restriction: 'easy-only' })).toBe(
        'restriction needs medical type'
      )
      expect(whyRefused({ ...draft, endsOn: null })).toBe(
        'until cleared needs medical type'
      )
    }
  )

  it.each(['illness', 'injury', 'surgery'] as const)(
    'lets %s run until cleared, with a limit',
    (type) => {
      const draft = after(
        { kind: 'type', type },
        { kind: 'until cleared', on: true },
        { kind: 'restriction', restriction: 'easy-cycling-only' }
      )

      expect(draft).toMatchObject({
        endsOn: null,
        restriction: 'easy-cycling-only',
      })
      expect(whyRefused(draft)).toBeUndefined()
    }
  )

  it.each(['illness', 'injury', 'surgery'] as const)(
    'cannot save %s until what the doctor allows is chosen, with nothing chosen for them',
    (type) => {
      const draft = after(
        { kind: 'type', type: 'holiday' },
        { kind: 'type', type }
      )

      expect(whyRefused(draft)).toBe('no limits chosen')
      expect(
        whyRefused(
          editTimeOff(draft, { kind: 'restriction', restriction: null })
        )
      ).toBeUndefined()
    }
  )

  it('keeps the chosen limits when one medical kind changes to another', () => {
    expect(
      after(
        { kind: 'type', type: 'illness' },
        { kind: 'restriction', restriction: 'easy-only' },
        { kind: 'type', type: 'injury' }
      ).restriction
    ).toBe('easy-only')
  })

  it('eases back in only after a busy period, and forgets it on any other kind', () => {
    const busy = after(
      { kind: 'type', type: 'busy' },
      { kind: 'ease back', on: true }
    )

    expect(busy.easeBack).toBe(true)
    expect(editTimeOff(busy, { kind: 'type', type: 'holiday' }).easeBack).toBe(
      false
    )
    expect(
      after({ kind: 'type', type: 'holiday' }, { kind: 'ease back', on: true })
        .easeBack
    ).toBe(false)
    expect(whyRefused({ ...busy, type: 'travel' })).toBe(
      'ease back in needs busy'
    )
  })

  it('names Sports Still Possible only for time off that is not medical, and drops them for an illness, injury or surgery', () => {
    const gear = after(
      { kind: 'type', type: 'gear' },
      { kind: 'still possible', sport: 'cycling', on: true },
      { kind: 'still possible', sport: 'running', on: true },
      { kind: 'still possible', sport: 'cycling', on: false }
    )
    const ill = editTimeOff(gear, { kind: 'type', type: 'illness' })

    expect(gear.stillPossible).toEqual(['running'])
    expect(ill.stillPossible).toEqual([])
    expect(
      editTimeOff(ill, { kind: 'still possible', sport: 'running', on: true })
        .stillPossible
    ).toEqual([])
    expect(
      whyRefused({ ...ill, restriction: null, stillPossible: ['running'] })
    ).toBe('still possible needs non-medical type')
  })

  it("offers the Athlete's own running and cycling, both before they chose, and any already named", () => {
    expect(sportsToOffer(['running', 'strength'], [])).toEqual(['running'])
    expect(sportsToOffer(undefined, [])).toEqual(['running', 'cycling'])
    expect(sportsToOffer(['running'], ['cycling'])).toEqual([
      'running',
      'cycling',
    ])
  })

  it('moves the last day along when the first moves past it', () => {
    expect(
      after(
        { kind: 'type', type: 'travel' },
        { kind: 'starts', on: '2027-03-09' }
      ).endsOn
    ).toBe('2027-03-09')
  })

  it('refuses a last day before the first, and days outside 2000 to 2999', () => {
    const travel = after({ kind: 'type', type: 'travel' })

    expect(whyRefused({ ...travel, endsOn: '2027-03-01' })).toBe(
      'ends before start'
    )
    expect(whyRefused({ ...travel, startsOn: '1999-12-31' })).toBe(
      'out of range'
    )
  })
})

describe('ending time off today', () => {
  const injury = {
    id: '0193a1b2-0000-7000-8000-00000000000a',
    type: 'injury' as const,
    startsOn: '2027-03-02',
    endsOn: null,
    restriction: 'no-running' as const,
    easeBack: false,
  }

  it('is offered for time off until cleared once it has started', () => {
    expect(canEndToday(injury, '2027-03-10')).toBe(true)
    expect(canEndToday(injury, '2027-03-01')).toBe(false)
  })

  it('is offered only while it would make dated time off shorter', () => {
    const dated = { ...injury, endsOn: '2027-03-20' }

    expect(canEndToday(dated, '2027-03-10')).toBe(true)
    expect(canEndToday(dated, '2027-03-20')).toBe(false)
  })
})
