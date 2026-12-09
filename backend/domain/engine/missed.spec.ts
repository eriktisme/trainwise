import { describe, expect, it } from 'vitest'

import { codesOf, weeksOf, workoutsOf } from './examples'
import { missEveryFourth } from './golden/missed'
import { SCENARIOS } from './golden/scenarios'
import type { PlanInput } from './inputs'
import { resolveMissed } from './missed'
import type { SeasonPlan, Workout } from './plan'
import { planSeason } from './plan-season'

const sizeOf = (w: Workout): [number, number] =>
  w.kind === 'goal-event' ? [0, 0] : [w.trainingLoad, w.minutes]

// Each Week's Training Load and minutes after `today`, and how many Workouts each day holds.
const restOf = (plan: SeasonPlan, today: string) => {
  const days = new Map<string, number>()
  for (const w of workoutsOf(plan))
    days.set(w.date, (days.get(w.date) ?? 0) + 1)
  return {
    weeks: weeksOf(plan).map((week) =>
      week.workouts
        .filter((w) => w.date > today)
        .map(sizeOf)
        .reduce(([load, minutes], [l, m]) => [load + l, minutes + m], [0, 0])
    ),
    days,
  }
}

const missedOn = (scenario: string, date: string, today: string) => {
  const input = SCENARIOS[scenario] as PlanInput
  const plan = planSeason(input)
  const missed = workoutsOf(plan).filter(
    (w) => w.date === date && w.kind === 'hard'
  )
  return resolveMissed(input, plan, missed, today)
}

describe('a Missed Workout', () => {
  it.each(Object.entries(SCENARIOS))(
    'of the %s season, every fourth one missed, never adds load or time to the rest of its Week, nor a session to a day',
    (_, scenario) => {
      const crammed = missEveryFourth(scenario).flatMap(
        ({ today, before, after }) => {
          const was = restOf(before, today)
          const now = restOf(after, today)
          return now.weeks
            .flatMap(([load, minutes], i) => {
              const [wasLoad, wasMinutes] = was.weeks[i] ?? [0, 0]
              return load > wasLoad || minutes > wasMinutes ? [today] : []
            })
            .concat(
              [...now.days].flatMap(([day, count]) =>
                count > (was.days.get(day) ?? 0) ? [day] : []
              )
            )
        }
      )

      expect(crammed).toEqual([])
    }
  )

  it('is rescheduled as planned in place of a later easy session of its Sport, the other easy ones shortened to make room', () => {
    const { resolutions, changes } = missedOn(
      'time-crunched',
      '2027-05-03',
      '2027-05-04'
    )

    expect(
      resolutions.map(({ resolution, instead }) => [resolution, instead?.date])
    ).toEqual([['reschedule', '2027-05-06']])
    expect(changes.map(({ to }) => [to.date, to.kind])).toEqual([
      ['2027-05-06', 'hard'],
      ['2027-05-05', 'easy'],
      ['2027-05-08', 'easy'],
    ])
    expect(changes.map(({ to }) => codesOf(to.reasons).at(-1))).toEqual([
      'rescheduled',
      'makes-room',
      'makes-room',
    ])
  })

  it('is replaced by its shorter version when the rest of its Week has no room for it as planned', () => {
    const { resolutions, changes } = missedOn(
      'two-event',
      '2027-01-13',
      '2027-01-14'
    )

    expect(
      resolutions.map(({ resolution, instead }) => [resolution, instead?.date])
    ).toEqual([['replace', '2027-01-15']])
    expect(changes.map(({ to }) => codesOf(to.reasons))).toEqual([
      expect.arrayContaining(['shortened', 'rescheduled']),
    ])
  })
})
