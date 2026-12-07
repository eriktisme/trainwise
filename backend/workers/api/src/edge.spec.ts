import { describe, expect, it } from 'vitest'

import { app } from './app'
import { isServed } from './edge'

// A request path the route would answer, with each parameter and wildcard filled in.
const pathFor = (route: string): string =>
  route.replace(/:[^/]+/g, 'x').replace(/\*/g, 'x')

describe('the edge allowlist', () => {
  it('lets through every route the API registers', () => {
    const blocked = app.routes
      .map(({ method, path }) => ({ method, path: pathFor(path) }))
      .filter(({ path }) => !isServed(path))

    expect(blocked).toEqual([])
  })
})
