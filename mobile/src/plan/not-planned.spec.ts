import { describe, expect, it } from 'vitest'

import { changeLine, draftedFrom, plannedTimeOff } from './not-planned'

const TODAY = '2026-12-18'
const marathon = {
  kind: 'goal-event-added',
  name: 'Spring Marathon',
  date: '2027-04-11',
}
const timeOff = {
  kind: 'time-off-added',
  date: '2027-03-03',
  endsOn: '2027-03-09',
}

describe('the words of a declined Draft', () => {
  it('names each change it was drafted from, and those declined before apart', () => {
    expect(
      draftedFrom(new Date(2026, 11, 18), [marathon, timeOff], TODAY)
    ).toBe(
      'Drafted 18 December after you added Spring Marathon and time off from 3 to 9 March 2027.'
    )
    expect(
      draftedFrom(
        new Date(2026, 11, 20),
        [
          { kind: 'availability' },
          { ...marathon, declinedBefore: true },
          { ...timeOff, declinedBefore: true },
        ],
        TODAY
      )
    ).toBe(
      'Drafted 20 December after you changed when you can train. It also holds Spring Marathon and time off from 3 to 9 March 2027, which you declined before.'
    )
  })

  it('lists a race by its name and day, and leaves out a kind this build has no words for', () => {
    expect(changeLine(marathon, TODAY)).toBe('Spring Marathon, 11 April 2027')
    expect(changeLine({ kind: 'course' }, TODAY)).toBeUndefined()
  })

  it('leaves the declined time off out of the plan in force, and keeps the rest', () => {
    const kept = { startsOn: '2027-01-10', endsOn: '2027-01-12' }
    const declined = { startsOn: '2027-03-03', endsOn: '2027-03-09' }
    const notPlanned = {
      draftId: 'd',
      declinedAt: new Date(),
      changes: [timeOff],
    }

    expect(plannedTimeOff([kept, declined], notPlanned)).toEqual([kept])
  })
})
