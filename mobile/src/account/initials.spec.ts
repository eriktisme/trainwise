import { describe, expect, it } from 'vitest'

import { initialsOf } from './initials'

describe('initialsOf', () => {
  it('takes the first letter of the first and last names', () => {
    expect(initialsOf({ firstName: 'erik', lastName: 'van Dam' })).toBe('EV')
  })

  it('falls back to the email, then a question mark, for someone with no name', () => {
    expect(initialsOf({ email: 'maestro@trainwise.dev' })).toBe('M')
    expect(initialsOf({ firstName: ' ', lastName: null })).toBe('?')
  })
})
