import { describe, expect, it } from 'vitest'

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
  // The Training Load of the day before, which last night recovered from.
  readonly loadBefore: number
  readonly sleep?: number
  readonly restingHeartRate?: number
  readonly hrv?: number
}

const morningsOf = (key: SyntheticAthlete['key']): Morning[] => {
  const { activities, wellness } = seasonOf(key)
  const loadOn = new Map<string, number>()
  for (const { startedAt, trainingLoad } of activities) {
    const day = startedAt.toISOString().slice(0, 10)
    loadOn.set(day, (loadOn.get(day) ?? 0) + trainingLoad)
  }
  return wellness.map(({ day, measures }) => ({
    day,
    loadBefore:
      loadOn.get(new Date(Date.parse(day) - DAY).toISOString().slice(0, 10)) ??
      0,
    sleep: measures['sleep duration'],
    restingHeartRate: measures['resting heart rate'],
    hrv: measures['hrv rmssd'],
  }))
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
      load: days.reduce((sum, { loadBefore }) => sum + loadBefore, 0),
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
    'leaves %s with a higher resting heart rate and a lower HRV after a hard day than after a rest day',
    (key) => {
      const mornings = morningsOf(key)
      const loads = mornings
        .map(({ loadBefore }) => loadBefore)
        .toSorted((a, b) => b - a)
      const hardest = loads[Math.floor(loads.length / 4)] ?? 0
      const afterHard = mornings.filter(
        ({ loadBefore }) => loadBefore >= hardest
      )
      const afterRest = mornings.filter(({ loadBefore }) => loadBefore === 0)

      const restingHeartRate = (days: Morning[]) =>
        mean(days.map((day) => day.restingHeartRate))
      expect(restingHeartRate(afterHard)).toBeGreaterThan(
        restingHeartRate(afterRest)
      )
      if (syntheticAthlete(key).body.hrvRmssd !== null)
        expect(mean(afterHard.map(({ hrv }) => hrv))).toBeLessThan(
          mean(afterRest.map(({ hrv }) => hrv))
        )
    }
  )

  it('leaves the time-crunched athlete, whose hours change every week, worse after their hardest week than after their easiest', () => {
    const byLoad = weeksOf('time-crunched').toSorted((a, b) => a.load - b.load)
    const easiest = byLoad[0]
    const hardest = byLoad.at(-1)

    expect(hardest?.restingHeartRate).toBeGreaterThan(
      (easiest?.restingHeartRate ?? 0) + 1
    )
    expect(hardest?.hrv).toBeLessThan((easiest?.hrv ?? 0) * 0.9)
  })

  it("raises the two-event athlete's resting heart rate and lowers their HRV around their illness, lets both recover, and dips again as training builds back", () => {
    const mornings = morningsOf('two-event')
    const illFrom = (syntheticAthlete('two-event').illFrom?.(WEEKS) ?? 0) * 7
    const usual = mornings.slice(0, 28)
    const ill = mornings.slice(illFrom - 2, illFrom + 5)
    const back = mornings.slice(illFrom + 21, illFrom + 28)
    // Their sharpest rise in training, from nothing to a full build.
    const building = mornings.slice(illFrom + 29, illFrom + 43)
    const restingHeartRate = (days: Morning[]) =>
      mean(days.map((day) => day.restingHeartRate))
    const hrv = (days: Morning[]) => mean(days.map((day) => day.hrv))

    expect(restingHeartRate(ill)).toBeGreaterThan(restingHeartRate(usual) + 5)
    expect(hrv(ill)).toBeLessThan(hrv(usual) * 0.8)
    expect(
      Math.abs(restingHeartRate(back) - restingHeartRate(usual))
    ).toBeLessThan(1.5)
    expect(hrv(back)).toBeGreaterThan(hrv(usual) * 0.9)
    expect(restingHeartRate(building)).toBeGreaterThan(
      restingHeartRate(usual) + 1
    )
    expect(hrv(building)).toBeLessThan(hrv(usual) * 0.92)
  })

  it('has a resting heart rate every morning, some nights with no sleep or HRV, and no HRV for the novice, whose device records none', () => {
    for (const { key } of ROSTER) {
      const mornings = morningsOf(key)
      expect(mornings.every((day) => day.restingHeartRate !== undefined)).toBe(
        true
      )
      expect(mornings.some((day) => day.sleep === undefined)).toBe(true)
      expect(
        mornings
          .filter((day) => day.sleep === undefined)
          .every((day) => day.hrv === undefined)
      ).toBe(true)
      expect(mornings.some((day) => day.hrv !== undefined)).toBe(
        key !== 'novice'
      )
    }
  })
})
