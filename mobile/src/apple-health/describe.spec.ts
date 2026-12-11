import { describe, expect, it } from 'vitest'

import { missingNote } from './describe'

const received = { day: '2026-12-10', value: 48 }

describe('missingNote', () => {
  it('names only the kinds nothing arrived for, since iOS never says what was refused', () => {
    const note = missingNote(
      {
        'sleep duration': received,
        'resting heart rate': received,
      },
      false
    )

    expect(note).toContain('heart-rate variability')
    expect(note).not.toContain('sleep')
    expect(missingNote({}, false)).toBeDefined()
    expect(
      missingNote(
        {
          'sleep duration': received,
          'resting heart rate': received,
          'hrv sdnn': received,
        },
        false
      )
    ).toBeUndefined()
  })
})
