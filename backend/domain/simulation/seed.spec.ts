import { describe, expect, it } from 'vitest'

import { syntheticUsers } from './seed'

describe('the Users of the Synthetic Athletes', () => {
  it('gives a Synthetic Athlete the Clerk User the list names, and the rest their made-up one', () => {
    const users = syntheticUsers(' novice = user_2clerk ')

    expect(users.novice).toBe('user_2clerk')
    expect(users['two-event']).toBe('user_synthetic_two_event')
  })

  it('refuses a key that is not on the roster, rather than seed nobody', () => {
    expect(() => syntheticUsers('beginner=user_2clerk')).toThrow(
      'SYNTHETIC_ATHLETE_USERS'
    )
  })

  it('refuses one User named for two Synthetic Athletes', () => {
    expect(() =>
      syntheticUsers('novice=user_2clerk,two-event=user_2clerk')
    ).toThrow('only one Synthetic Athlete')
  })

  it('refuses a pair that is not exactly key=user', () => {
    expect(() => syntheticUsers('novice=user_2clerk=extra')).toThrow(
      'write key=user_id'
    )
    expect(() => syntheticUsers('novice')).toThrow('write key=user_id')
  })
})
