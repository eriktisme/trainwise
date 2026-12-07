import { describe, expect, it } from 'vitest'

import { appReturnUrl } from './approval'

describe('the return to the app', () => {
  it('hands the code and state Intervals.icu sent on to the app', () => {
    const url = appReturnUrl(
      new URLSearchParams({ code: 'c0de', state: 'v1.a.b' })
    )

    expect(url).toBe('trainwise://connect-intervals?code=c0de&state=v1.a.b')
  })

  it('passes nothing else, so it can never send the browser elsewhere', () => {
    const url = appReturnUrl(
      new URLSearchParams({
        error: 'access_denied',
        redirect: 'https://elsewhere.example',
      })
    )

    expect(url).toBe('trainwise://connect-intervals?error=access_denied')
  })
})
