import { describe, expect, it } from 'vitest'

import type { EnduranceWorkout, Step } from '@/domain/engine'

import { beforeDayOf, workoutText } from './delivery'

const step = (
  kind: Step['kind'],
  minutes: number,
  targets: Partial<Step['targets']>
): Step => ({
  kind,
  minutes,
  intensity: 'threshold',
  targets: { power: null, pace: null, heartRate: null, zone: null, ...targets },
})

const workout = (
  sport: EnduranceWorkout['sport'],
  targets: Partial<Step['targets']>
): EnduranceWorkout => ({
  kind: 'hard',
  date: '2027-01-05',
  sport,
  template: sport === 'running' ? 'threshold-run' : 'threshold-ride',
  minutes: 59,
  trainingLoad: 70,
  warmUp: step('warm-up', 15, targets),
  main: {
    repeats: 3,
    work: step('work', 8, targets),
    recovery: step('recovery', 2, targets),
  },
  coolDown: step('cool-down', 10, targets),
  reasons: [],
})

// Expands the text the way Intervals.icu's Workout Builder does: a line ending in `Nx` repeats the steps under it until an empty line.
const asTheWatchShows = (text: string) => {
  const steps: { cue: string; minutes: number }[] = []
  let block: { times: number; steps: typeof steps } | null = null
  const close = () => {
    if (block !== null)
      for (let i = 0; i < block.times; i += 1) steps.push(...block.steps)
    block = null
  }
  for (const line of text.split('\n')) {
    const times = /(\d+)x$/.exec(line)?.[1]
    const parsed = /^- (\w+) (\d+)m/.exec(line)
    if (times !== undefined) {
      close()
      block = { times: Number(times), steps: [] }
    } else if (parsed !== null) {
      const each = { cue: parsed[1] ?? '', minutes: Number(parsed[2]) }
      if (block === null) steps.push(each)
      else block.steps.push(each)
    } else close()
  }
  close()
  return steps
}

// The steps the watch shows come from this text, in Intervals.icu's Workout Builder syntax.
describe("a Workout's steps for Intervals.icu", () => {
  it('give a ride its watts and repeats as a block', () => {
    expect(
      workoutText(workout('cycling', { power: { low: 238, high: 263 } }))
    ).toBe(
      [
        '- Warmup 15m 238-263w',
        '',
        'Main set 2x',
        '- Work 8m 238-263w',
        '- Recovery 2m 238-263w',
        '',
        '- Work 8m 238-263w',
        '- Cooldown 10m 238-263w',
      ].join('\n')
    )
  })

  // Intervals.icu repeats every step of a block, so a set of N carries N-1 recoveries only if the last work step stands alone.
  it.each([2, 3, 4])(
    'give a set of %i repeats a recovery only between its work steps, adding up to the planned minutes',
    (repeats) => {
      const steps = asTheWatchShows(
        workoutText({
          ...workout('cycling', {}),
          main: {
            repeats,
            work: step('work', 8, {}),
            recovery: step('recovery', 2, {}),
          },
        })
      )

      expect(steps.filter((each) => each.cue === 'Work')).toHaveLength(repeats)
      expect(steps.filter((each) => each.cue === 'Recovery')).toHaveLength(
        repeats - 1
      )
      expect(steps.at(-2)?.cue).toBe('Work')
      expect(steps.reduce((sum, each) => sum + each.minutes, 0)).toBe(
        15 + 10 + repeats * 8 + (repeats - 1) * 2
      )
    }
  )

  it('give a run its pace per kilometre, and a heart-rate Zone where no pace is known', () => {
    const paced = workoutText(
      workout('running', { pace: { low: 245, high: 258 } })
    )
    const byHeart = workoutText(
      workout('running', {
        heartRate: { low: 160, high: 168 },
        zone: { kind: 'heart-rate', number: 4, name: null },
      })
    )

    expect(paced.split('\n')[0]).toBe('- Warmup 15m 4:05/km-4:18/km Pace')
    expect(byHeart.split('\n')[0]).toBe('- Warmup 15m Z4 HR')
  })
})

describe('whether a Workout reached the calendar before its day', () => {
  // 23:30 UTC, already 00:30 the next day in Amsterdam, and 13:30 in the furthest east.
  const now = new Date('2027-01-04T23:30:00Z')

  it('judges the day in the Athlete’s own time zone', () => {
    expect(beforeDayOf('2027-01-05', now, 'Europe/Amsterdam')).toBe(false)
    expect(beforeDayOf('2027-01-05', now, 'America/New_York')).toBe(true)
  })

  it('without a zone, counts a day begun anywhere as begun', () => {
    expect(beforeDayOf('2027-01-05', now, null)).toBe(false)
    expect(beforeDayOf('2027-01-06', now, null)).toBe(true)
  })
})
