import { describe, expect, it } from 'vitest'

import { earlierScreens, rememberTitle } from './back-history'

describe('earlierScreens', () => {
  it('lists the screens below, nearest first, with how far back each is', () => {
    rememberTitle('home', 'Home')
    rememberTitle('week', 'Week of 14 December')
    const routes = [
      { key: 'tabs', state: { index: 0, routes: [{ key: 'home' }] } },
      { key: 'week' },
      { key: 'workout' },
    ]
    expect(earlierScreens(routes, 2)).toEqual([
      { title: 'Week of 14 December', steps: 1 },
      { title: 'Home', steps: 2 },
    ])
  })
  it('lists a title once, going to the nearer screen with it', () => {
    rememberTitle('home', 'Home')
    rememberTitle('again', 'Home')
    const routes = [{ key: 'home' }, { key: 'again' }, { key: 'readiness' }]
    expect(earlierScreens(routes, 2)).toEqual([{ title: 'Home', steps: 1 }])
  })
})
