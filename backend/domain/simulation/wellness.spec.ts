import { describe, expect, it } from 'vitest'

import { dayIn } from '@/domain/platform/time-zone'

import { ROSTER, syntheticAthlete, type SyntheticAthlete } from './roster'
import { simulateSeason } from './season'

// A Thursday afternoon, so the last week is part done.
const ENDS_ON = new Date('2027-01-14T15:00:00Z')
const WEEKS = 24
const DAY = 24 * 60 * 60 * 1000

const seasonOf = (key: SyntheticAthlete['key']) =>
  simulateSeason(syntheticAthlete(key), {
    seed: 'spec',
    endsOn: ENDS_ON,
    weeks: WEEKS,
  })

interface Morning {
  readonly day: string
  // What the day before held, which last night recovered from.
  readonly before: 'rest' | 'easy' | 'hard' | 'between'
  readonly load: number
  readonly sleep?: number
  readonly restingHeartRate?: number
  readonly hrv?: number
}

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)

// Every day of the season, those with nothing recorded too, so an index is days since the first Monday.
const morningsOf = (key: SyntheticAthlete['key']): Morning[] => {
  const { activities, wellness } = seasonOf(key)
  const sessions = new Map<string, { load: number; intensity: number }>()
  for (const { startedAt, durationSeconds, trainingLoad } of activities) {
    const day = dayIn(startedAt, syntheticAthlete(key).timeZone)
    const held = sessions.get(day) ?? { load: 0, intensity: 0 }
    sessions.set(day, {
      load: held.load + trainingLoad,
      intensity: Math.max(
        held.intensity,
        Math.sqrt(trainingLoad / ((durationSeconds / 3600) * 100))
      ),
    })
  }
  const loads = [...sessions.values()]
    .map(({ load }) => load)
    .toSorted((a, b) => a - b)
  const median = loads[Math.floor(loads.length / 2)] ?? 0
  const recorded = new Map(wellness.map(({ day, measures }) => [day, measures]))
  const first = Date.parse(wellness[0]?.day ?? '')
  const last = Date.parse(wellness.at(-1)?.day ?? '')
  const mornings: Morning[] = []
  for (let at = first; at <= last; at += DAY) {
    const before = sessions.get(dayOf(at - DAY))
    const measures = recorded.get(dayOf(at)) ?? {}
    mornings.push({
      day: dayOf(at),
      // Hard from intervals or threshold work, or from a day a third bigger than their usual one.
      before:
        before === undefined
          ? 'rest'
          : before.intensity >= 0.9 || before.load >= 1.3 * median
            ? 'hard'
            : before.intensity < 0.85 && before.load <= 1.1 * median
              ? 'easy'
              : 'between',
      load: before?.load ?? 0,
      sleep: measures['sleep duration'],
      restingHeartRate: measures['resting heart rate'],
      hrv: measures['hrv rmssd'],
    })
  }
  return mornings
}

const mean = (values: readonly (number | undefined)[]): number => {
  const known = values.filter((value) => value !== undefined)
  return known.reduce((sum, value) => sum + value, 0) / known.length
}

const fixed = (value: number, digits = 0): string =>
  Number.isNaN(value) ? '-' : value.toFixed(digits)

interface Week {
  readonly load: number
  readonly sleepHours: number
  readonly restingHeartRate: number
  readonly hrv: number
  readonly noSleep: number
}

// Each week's Training Load, Monday to Sunday, and the seven mornings after it.
const weeksOf = (key: SyntheticAthlete['key']): Week[] => {
  const mornings = morningsOf(key)
  const weeks: Week[] = []
  for (let week = 0; week * 7 < mornings.length; week++) {
    const days = mornings.slice(week * 7 + 1, week * 7 + 8)
    weeks.push({
      load: days.reduce((sum, { load }) => sum + load, 0),
      sleepHours: mean(days.map(({ sleep }) => sleep && sleep / 3600)),
      restingHeartRate: mean(days.map((day) => day.restingHeartRate)),
      hrv: mean(days.map(({ hrv }) => hrv)),
      noSleep: days.filter(({ sleep }) => sleep === undefined).length,
    })
  }
  return weeks
}

const rendered = (key: SyntheticAthlete['key']): string =>
  [
    "# Each week's Training Load, Monday to Sunday, and the means of the seven mornings after it.",
    'week  load  sleep h  resting HR  HRV  no sleep',
    ...weeksOf(key).map((week, i) =>
      [
        String(i + 1).padStart(4),
        fixed(week.load).padStart(5),
        fixed(week.sleepHours, 1).padStart(8),
        fixed(week.restingHeartRate, 1).padStart(11),
        fixed(week.hrv).padStart(4),
        String(week.noSleep).padStart(9),
      ].join(' ')
    ),
    '',
  ].join('\n')

describe("a Synthetic Athlete's wellness", () => {
  it.each(ROSTER.map(({ key }) => key))(
    "follows %s's training week by week",
    async (key) => {
      await expect(rendered(key)).toMatchFileSnapshot(`./wellness/${key}.txt`)
    }
  )

  it.each(ROSTER.map(({ key }) => key))(
    'leaves %s worse the morning after a hard or long session, and no worse after an easy one than after rest',
    (key) => {
      const mornings = morningsOf(key)
      const illFrom = syntheticAthlete(key).illFrom?.(WEEKS)
      // Leaves out the two-event athlete's illness, which falls on rest days.
      const well = mornings.filter(
        (_, day) =>
          illFrom === undefined ||
          day < illFrom * 7 - 4 ||
          day > illFrom * 7 + 18
      )
      const after = (before: Morning['before']) =>
        well.filter((morning) => morning.before === before)
      const restingHeartRate = (days: Morning[]) =>
        mean(days.map((day) => day.restingHeartRate))
      const hrv = (days: Morning[]) => mean(days.map((day) => day.hrv))

      expect(restingHeartRate(after('hard'))).toBeGreaterThan(
        restingHeartRate(after('easy')) + 0.75
      )
      expect(
        Math.abs(
          restingHeartRate(after('easy')) - restingHeartRate(after('rest'))
        )
      ).toBeLessThan(1)
      if (syntheticAthlete(key).body.hrvRmssd !== null)
        expect(hrv(after('hard'))).toBeLessThan(hrv(after('easy')) * 0.95)
    }
  )

  it('leaves the time-crunched athlete, whose hours change every week, worse in the week after their hardest week than after their easiest', () => {
    const weeks = weeksOf('time-crunched')
    const byLoad = weeks
      .map((week, i) => ({ load: week.load, next: weeks[i + 1] }))
      .filter(({ next }) => next !== undefined)
      .toSorted((a, b) => a.load - b.load)
    const easiest = byLoad[0]?.next
    const hardest = byLoad.at(-1)?.next

    expect(hardest?.restingHeartRate).toBeGreaterThan(
      (easiest?.restingHeartRate ?? 0) + 1
    )
    expect(hardest?.hrv).toBeLessThan((easiest?.hrv ?? 0) * 0.92)
  })

  it("raises the two-event athlete's resting heart rate and lowers their HRV around their illness, lets both recover, and dips again as training builds back", () => {
    const mornings = morningsOf('two-event')
    const off = (syntheticAthlete('two-event').illFrom?.(WEEKS) ?? 0) * 7
    const back = off + 14
    const usual = mornings.slice(off - 35, off - 7)
    const ill = mornings.slice(off - 2, off + 5)
    const firstWeekBack = mornings.slice(back + 1, back + 8)
    // Their sharpest rise in training, from nothing to a full build.
    const building = mornings.slice(back + 15, back + 43)
    const restingHeartRate = (days: Morning[]) =>
      mean(days.map((day) => day.restingHeartRate))
    const hrv = (days: Morning[]) => mean(days.map((day) => day.hrv))

    expect(restingHeartRate(ill)).toBeGreaterThan(restingHeartRate(usual) + 5)
    expect(hrv(ill)).toBeLessThan(hrv(usual) * 0.8)
    expect(restingHeartRate(firstWeekBack)).toBeLessThan(
      restingHeartRate(usual) + 1
    )
    expect(hrv(firstWeekBack)).toBeGreaterThan(hrv(usual) * 0.9)
    expect(restingHeartRate(building)).toBeGreaterThan(
      restingHeartRate(usual) + 0.75
    )
    expect(hrv(building)).toBeLessThan(hrv(usual) * 0.95)
  })

  it('leaves a few nights in a row with nothing recorded for each athlete, and no HRV on a night with no sleep', () => {
    for (const { key } of ROSTER) {
      const mornings = morningsOf(key)
      const away = mornings.map(
        (day) => day.restingHeartRate === undefined && day.sleep === undefined
      )
      const longest = away.reduce(
        (run, gone) => {
          const current = gone ? run.current + 1 : 0
          return { current, longest: Math.max(run.longest, current) }
        },
        { current: 0, longest: 0 }
      ).longest

      expect(longest).toBeGreaterThanOrEqual(3)
      expect(
        mornings
          .filter((day) => day.sleep === undefined)
          .every((day) => day.hrv === undefined)
      ).toBe(true)
    }
  })
})
