import { describe, expect, it } from 'vitest'

import { type HealthSamples, summarise } from './summaries'

// The specs run in Europe/Amsterdam, so these are a phone's local times.
const at = (local: string) => new Date(local)

const watch = (start: string, end: string) => ({
  start: at(start),
  end: at(end),
  source: 'com.apple.health.watch',
  watch: true,
})

const app = (start: string, end: string) => ({
  start: at(start),
  end: at(end),
  source: 'com.example.sleep',
  watch: false,
})

const none: HealthSamples = { asleep: [], restingHeartRate: [], hrvSdnn: [] }

const opened = { opened: true }

const valueOf = (
  summaries: ReturnType<typeof summarise>,
  day: string,
  measure: string
) => summaries.find((s) => s.day === day && s.measure === measure)?.value

describe('summarise', () => {
  it("reads each morning's main night from one source, an Apple Watch first", () => {
    const summaries = summarise(
      {
        ...none,
        asleep: [
          app('2026-12-09T22:30', '2026-12-10T07:30'),
          // An evening nap before bed is not the night.
          watch('2026-12-09T19:00', '2026-12-09T19:30'),
          // Half an hour awake in the night stays awake, though the app slept through it.
          watch('2026-12-09T23:00', '2026-12-10T03:00'),
          watch('2026-12-10T03:30', '2026-12-10T07:00'),
        ],
      },
      at('2026-12-10T08:00'),
      opened
    )

    expect(summaries).toEqual([
      { day: '2026-12-10', measure: 'sleep duration', value: 7.5 * 3600 },
    ])
  })

  it('sends tonight only once it is surely over: opened, or two hours after it ended', () => {
    const samples = {
      ...none,
      asleep: [app('2026-12-09T23:00', '2026-12-10T02:30')],
    }
    const sleep = (now: string, options: { opened: boolean }) =>
      valueOf(
        summarise(samples, at(now), options),
        '2026-12-10',
        'sleep duration'
      )

    expect(sleep('2026-12-10T02:40', { opened: false })).toBeUndefined()
    expect(sleep('2026-12-10T04:31', { opened: false })).toBe(3.5 * 3600)
    expect(sleep('2026-12-10T02:40', opened)).toBe(3.5 * 3600)
    // Tonight is tomorrow's, which is never sent before it begins.
    expect(
      summarise(
        { ...none, asleep: [app('2026-12-10T19:00', '2026-12-10T20:00')] },
        at('2026-12-10T23:30'),
        opened
      )
    ).toEqual([])
  })

  it('takes HRV from the night asleep, and a day with no night only once it has ended', () => {
    const summaries = summarise(
      {
        ...none,
        asleep: [watch('2026-12-09T23:00', '2026-12-10T07:00')],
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
      at('2026-12-11T10:00'),
      opened
    )

    expect(valueOf(summaries, '2026-12-10', 'hrv sdnn')).toBe(45)
    expect(valueOf(summaries, '2026-12-08', 'hrv sdnn')).toBe(60)
    expect(valueOf(summaries, '2026-12-11', 'hrv sdnn')).toBeUndefined()
  })

  it('files each value under the day where it was recorded, and reads only today and the 42 days before', () => {
    const summaries = summarise(
      {
        ...none,
        restingHeartRate: [
          { at: at('2026-10-29T09:00'), value: 50 },
          { at: at('2026-10-30T09:00'), value: 48 },
          { at: at('2026-10-30T15:00'), value: 49 },
          // The evening of the 10th in New York, already the 11th here.
          {
            at: at('2026-12-11T05:30'),
            value: 52,
            timeZone: 'America/New_York',
          },
        ],
      },
      at('2026-12-11T10:00'),
      opened
    )

    expect(summaries).toEqual([
      { day: '2026-10-30', measure: 'resting heart rate', value: 48.5 },
      { day: '2026-12-10', measure: 'resting heart rate', value: 52 },
    ])
  })
})
