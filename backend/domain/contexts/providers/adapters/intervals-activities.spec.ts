import { describe, expect, it } from 'vitest'

import { errorIdentity } from '@/domain/platform/log'

import { httpIntervalsActivities } from './intervals-activities'

const answering =
  (body: unknown): typeof fetch =>
  async () =>
    Response.json(body)

describe('an Activity Intervals.icu answers in an unknown shape', () => {
  it('is named by the fields that broke, never by their values', async () => {
    const intervals = httpIntervalsActivities(
      'http://intervals.test',
      answering({
        id: 'i1',
        name: 'Long run with Sam',
        icu_average_watts: 'Long run with Sam',
        icu_intervals: [{ average_watts: 210 }, { average_watts: 'Sam' }],
      })
    )

    const failure = await intervals
      .activity({ accessToken: 'token', activityId: 'i1' })
      .catch((error: unknown) => error)

    const identity = errorIdentity(failure)
    expect(identity).toBe(
      'UnknownShape intervals.activity at icu_average_watts, icu_intervals.*.average_watts'
    )
    expect(identity).not.toContain('Sam')
  })
})
