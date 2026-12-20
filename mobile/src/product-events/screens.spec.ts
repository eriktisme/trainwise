import { describe, expect, it } from 'vitest'

import { fromOf, screenOf, type ShownState } from './screens'

// The state Expo Router keeps for a signed-in screen opened over the tabs, with the ID only in its params.
const shown = (...names: string[]) =>
  names.reduceRight<ShownState | undefined>(
    (inner, name) => ({
      index: 0,
      routes: [{ name, ...(inner === undefined ? {} : { state: inner }) }],
    }),
    undefined
  )

describe('the screen PostHog is told of', () => {
  it('is the route pattern, so a Conversation is never named by its ID', () => {
    expect(screenOf(shown('(app)', 'conversation/[id]'))).toBe(
      '/conversation/[id]'
    )
  })

  it('names Home, the first tab, by the root address', () => {
    expect(screenOf(shown('(app)', '(tabs)', 'index'))).toBe('/')
  })

  it('follows the route each navigator shows, not the first it holds', () => {
    expect(
      screenOf({
        index: 1,
        routes: [{ name: 'sign-in' }, { name: '(app)', state: shown('plan') }],
      })
    ).toBe('/plan')
  })

  it('names nothing before a navigator shows a route', () => {
    expect(screenOf(undefined)).toBeUndefined()
  })
})

const opened = (params: object): ShownState => ({
  index: 0,
  routes: [
    {
      name: '(app)',
      state: { index: 0, routes: [{ name: 'fitness-and-fatigue', params }] },
    },
  ],
})

describe('how a screen was reached', () => {
  it('is the way into a Progress section, the index or the bell', () => {
    expect(fromOf(opened({ from: 'progress' }))).toBe('progress')
    expect(fromOf(opened({ from: 'bell' }))).toBe('bell')
  })

  it('is the Today widget for the Workout or Home its link opened', () => {
    expect(fromOf(opened({ id: 'a-workout', from: 'widget' }))).toBe('widget')
  })

  it('never carries any other word a link holds, such as a screen title', () => {
    expect(fromOf(opened({ from: 'Progress', id: 'a-goal-event' }))).toBe(
      undefined
    )
  })
})
