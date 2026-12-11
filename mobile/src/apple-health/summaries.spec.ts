import { describe, expect, it } from 'vitest'

import { type HealthSamples, summarise } from './summaries'

// The specs run in Europe/Amsterdam, so these are a phone's local times.
const at = (local: string) => new Date(local)

const span = (start: string, end: string) => ({
  start: at(start),
  end: at(end),
})

const none: HealthSamples = { asleep: [], restingHeartRate: [], hrvSdnn: [] }

const valueOf = (
  summaries: ReturnType<typeof summarise>,
  day: string,
  measure: string
) => summaries.find((s) => s.day === day && s.measure === measure)?.value

describe('summarise', () => {
  it('files a night under the morning woken, counting a watch and a phone that overlap once', () => {
    const summaries = summarise(
      {
        ...none,
        asleep: [
          // An evening nap belongs to the next morning's night.
          span('2026-12-09T19:00', '2026-12-09T19:30'),
          span('2026-12-09T23:00', '2026-12-10T03:00'),
          // The phone's record of the same night overlaps the watch's.
          span('2026-12-10T02:00', '2026-12-10T07:00'),
        ],
      },
      at('2026-12-10T08:00')
    )

    expect(summaries).toEqual([
      { day: '2026-12-10', measure: 'sleep duration', value: 8.5 * 3600 },
    ])
  })

  it('files tonight under tomorrow, so a night not yet over is never sent', () => {
    const summaries = summarise(
      { ...none, asleep: [span('2026-12-10T19:00', '2026-12-10T20:00')] },
      at('2026-12-10T23:30')
    )

    expect(summaries).toEqual([])
  })

  it('takes HRV from the night asleep, and a day with no night only once it has ended', () => {
    const summaries = summarise(
      {
        ...none,
        asleep: [span('2026-12-09T23:00', '2026-12-10T07:00')],
        hrvSdnn: [
          { at: at('2026-12-10T02:00'), value: 40 },
          { at: at('2026-12-10T05:00'), value: 50 },
          // Taken awake on a day with a night, so left out.
          { at: at('2026-12-10T12:00'), value: 90 },
          // A day with no night, ended, and one not yet ended.
          { at: at('2026-12-08T12:00'), value: 60 },
          { at: at('2026-12-11T09:00'), value: 70 },
        ],
      },
      at('2026-12-11T10:00')
    )

    expect(valueOf(summaries, '2026-12-10', 'hrv sdnn')).toBe(45)
    expect(valueOf(summaries, '2026-12-08', 'hrv sdnn')).toBe(60)
    expect(valueOf(summaries, '2026-12-11', 'hrv sdnn')).toBeUndefined()
  })

  it('reads only today and the 42 days before', () => {
    const summaries = summarise(
      {
        ...none,
        restingHeartRate: [
          { at: at('2026-10-29T09:00'), value: 50 },
          { at: at('2026-10-30T09:00'), value: 48 },
          { at: at('2026-10-30T15:00'), value: 49 },
        ],
      },
      at('2026-12-11T10:00')
    )

    expect(summaries).toEqual([
      { day: '2026-10-30', measure: 'resting heart rate', value: 48.5 },
    ])
  })
})
