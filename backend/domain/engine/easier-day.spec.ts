import { describe, expect, it } from 'vitest'

import { easierDay } from './easier-day'
import { codesOf, input } from './examples'
import { SCENARIOS } from './golden/scenarios'
import { planSeason } from './plan-season'
import type { Judgement, Readiness } from './readiness'
import { keepsTodayNoHarder } from './today'

const plan = planSeason(input())
// The second Week: Tuesday's hard run, easy days after, Sunday's long run.
const TUESDAY = '2027-01-12'
const WEDNESDAY = '2027-01-13'
const SUNDAY = '2027-01-17'

const readiness = (
  day: string,
  judgement: Judgement | null = 'go-easier'
): Readiness => ({
  day,
  judgement,
  reasons: [
    { code: 'far-off', params: { part: 'hrv', position: 'below' } },
    { code: 'off', params: { part: 'sleep', position: 'below' } },
  ],
  parts: [],
})

const easier = (day: string, judgement?: Judgement | null) =>
  easierDay(input(), plan, readiness(day, judgement))

describe('an easier day for Readiness', () => {
  it('makes today’s hard session easy, saying why with Readiness’s own reasons', () => {
    const made = easier(TUESDAY)

    expect(made?.changes.map(({ from, to }) => [from.kind, to.kind])).toEqual([
      ['hard', 'easy'],
    ])
    expect(made?.reasons).toEqual([
      { code: 'readiness', params: { judgement: 'go-easier', day: TUESDAY } },
      { code: 'far-off', params: { part: 'hrv', position: 'below' } },
      { code: 'off', params: { part: 'sleep', position: 'below' } },
      {
        code: 'easier-day',
        params: {
          change: 'eased',
          sport: 'running',
          kind: 'hard',
          minutes: 45,
        },
      },
    ])
    expect(codesOf(made?.changes[0]?.to.reasons ?? [])).toContain(
      'eased-for-readiness'
    )
  })

  it('shortens a long session, which has no easier version', () => {
    const made = easier(SUNDAY, 'easy-only')

    expect(made?.changes.map(({ to }) => [to.kind, to.date])).toEqual([
      ['long', SUNDAY],
    ])
    expect(codesOf(made?.reasons ?? []).at(-1)).toBe('easier-day')
    expect(made?.reasons.at(-1)?.params.change).toBe('shortened')
  })

  it('proposes nothing on a ready day, without a judgement, or with nothing hard or long today', () => {
    expect(easier(TUESDAY, 'ready')).toBeNull()
    expect(easier(TUESDAY, null)).toBeNull()
    expect(easier(WEDNESDAY, 'easy-only')).toBeNull()
  })

  it('never leaves a hard Workout under easy only, nor makes today harder, on any hard or long day of any season', () => {
    const broken = Object.entries(SCENARIOS).flatMap(([key, at]) => {
      const season = planSeason(at)
      return season.phases
        .flatMap((phase) => phase.weeks)
        .flatMap((week) => week.workouts)
        .filter(({ kind }) => kind === 'hard' || kind === 'long')
        .flatMap(({ date }) =>
          (['go-easier', 'easy-only'] as const).flatMap((judgement) => {
            const made = easierDay(at, season, readiness(date, judgement))
            if (made === null) return []
            const today = made.changes.filter(({ to }) => to.date === date)
            const untouched = season.phases
              .flatMap((phase) => phase.weeks)
              .flatMap((week) => week.workouts)
              .filter(
                (w) =>
                  w.date === date &&
                  !made.changes.some(({ from }) => from === w)
              )
            const hardLeft =
              judgement === 'easy-only' &&
              [...untouched, ...today.map(({ to }) => to)].some(
                ({ kind }) => kind === 'hard'
              )
            return hardLeft ||
              !keepsTodayNoHarder(season, made.changes, date)
              ? [`${key} ${date} ${judgement}`]
              : []
          })
        )
    })

    expect(broken).toEqual([])
  })
})
