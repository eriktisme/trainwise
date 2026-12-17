import { describe, expect, it } from 'vitest'

import type { GoalEventRow } from '@/goal-events/rows'

import { shareCardOf } from './share'

const event: GoalEventRow = {
  id: 'g-half',
  name: 'City Half Marathon',
  date: '2026-12-13',
  sport: 'running',
  distanceMeters: 21_097,
  climbingMeters: 140,
  courseType: 'rolling',
  priority: 'A',
  minimumTargetSeconds: 6300,
  stretchTargetSeconds: 6000,
}

describe('a shared race image', () => {
  it('carries the race result and nothing else', () => {
    const fields = shareCardOf(
      {
        resultSeconds: 6192,
        forecast: {
          fastestSeconds: 6060,
          likelySeconds: 6180,
          slowestSeconds: 6300,
        },
      },
      event
    )

    expect(new Set(Object.keys(fields))).toEqual(
      new Set([
        'bar',
        'date',
        'distance',
        'forecast',
        'label',
        'name',
        'target',
        'time',
      ])
    )
    expect(new Set(Object.keys(fields.bar))).toEqual(
      new Set(['band', 'result', 'target'])
    )
    expect(fields).toMatchObject({
      date: '13 December 2026',
      name: 'City Half Marathon',
      distance: '21.1 km',
      time: '1:43:12',
      forecast: '1 h 41 to 1 h 45',
      target: '1 h 45',
    })
    // Neither the course, the Priority nor the stretch Target leave the phone in it.
    expect(JSON.stringify(fields)).not.toMatch(/rolling|140|"A"|1 h 40/)
  })

  it('puts the result inside the band when it was inside the Forecast', () => {
    const { bar } = shareCardOf(
      {
        resultSeconds: 6192,
        forecast: {
          fastestSeconds: 6060,
          likelySeconds: 6180,
          slowestSeconds: 6300,
        },
      },
      event
    )

    expect(bar.result).toBeGreaterThan(bar.band?.from ?? 1)
    expect(bar.result).toBeLessThan(bar.band?.to ?? 0)
  })
})
