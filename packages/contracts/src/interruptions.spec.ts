import { describe, expect, it } from 'vitest'

import { AddInterruption, EndInterruption } from './interruptions'

const injury = {
  id: '01936f6e-4c3a-7d2b-9a41-5e2f8c1b0a77',
  type: 'injury',
  startsOn: '2026-03-02',
  endsOn: null,
  restriction: 'no-running',
}

// Outside these the database cannot store the date, and the Command would block the outbox.
describe('the days of an Interruption', () => {
  it('may be anywhere from 2000 to 2999', () => {
    const atBounds = { ...injury, startsOn: '2000-01-01', endsOn: '2999-12-31' }

    expect(AddInterruption.safeParse(atBounds).success).toBe(true)
    expect(
      EndInterruption.safeParse({ id: injury.id, endsOn: '2999-12-31' }).success
    ).toBe(true)
  })

  it.each(['0000-01-01', '1999-12-31', '3000-01-01'])(
    'refuses %s as a first day, a last day or an end',
    (day) => {
      expect(
        AddInterruption.safeParse({ ...injury, startsOn: day }).success
      ).toBe(false)
      expect(
        AddInterruption.safeParse({ ...injury, endsOn: day }).success
      ).toBe(false)
      expect(
        EndInterruption.safeParse({ id: injury.id, endsOn: day }).success
      ).toBe(false)
    }
  )
})
