import {
  PainArea as Areas,
  PainSeverity as Severities,
  painEasingOf,
} from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { checkPlan } from './check'
import { dayNumber } from './days'
import { goalEvent, input, workoutsOf } from './examples'
import type { PainArea, PainReport, PainSeverity } from './inputs'
import { easePain, type PainChange, painEasings } from './pain'
import type { SeasonPlan, Workout } from './plan'
import { planSeason } from './plan-season'

const report = (overrides: Partial<PainReport> = {}): PainReport => ({
  id: 'knee',
  reportedOn: '2027-01-05',
  area: 'knee',
  severity: 'moderate',
  changesMovement: false,
  ...overrides,
})

describe('easing the coming days after pain', () => {
  it('keeps its Restriction in every later plan, and keeps a Goal Event inside it for the Athlete to confirm', () => {
    const race = goalEvent({ id: 'tune-up', date: '2027-01-09', priority: 'B' })
    const sore = input({ goalEvents: [goalEvent(), race] })
    const pained = { ...sore, painReports: [report()] }
    const confirm = {
      code: 'confirm-race',
      params: { pain: 'knee', reportedOn: '2027-01-05' },
    }

    const plan = planSeason(pained)
    const eased = easePain(pained, planSeason(sore), 'knee', '2027-01-04')

    const inWindow = workoutsOf(plan).filter(
      (w) => w.date >= '2027-01-05' && w.date <= '2027-01-09'
    )
    const raced = inWindow.filter((w) => w.kind === 'goal-event')
    expect(inWindow.length).toBeGreaterThan(raced.length)
    expect(
      inWindow.filter(
        (w) =>
          w.kind !== 'goal-event' &&
          (w.kind !== 'easy' || w.sport !== 'cycling' || w.minutes > 45)
      )
    ).toEqual([])
    expect(raced.map((w) => w.reasons.at(-1))).toEqual([confirm])
    // A plan from before the report keeps the race too, marked the same way.
    expect(
      eased?.changes
        .filter(({ before }) => before.kind === 'goal-event')
        .map(({ after }) => after?.reasons.at(-1))
    ).toEqual([confirm])
    expect(checkPlan(pained, plan)).toEqual([])
  })

  it('matches the copy the phone words its advice from, in @repo/contracts', () => {
    const reports = Areas.options.flatMap((area) =>
      Severities.options.flatMap((severity) =>
        [false, true].map((changesMovement) =>
          report({ area, severity, changesMovement })
        )
      )
    )

    for (const each of reports) {
      const [easing] = painEasings([each])
      expect({
        restriction: easing?.restriction,
        days: dayNumber(easing?.until ?? '') - dayNumber(each.reportedOn) + 1,
        seeAProfessional: easing?.seeAProfessional,
      }).toEqual(painEasingOf(each))
    }
  })

  it('lengthens a Restriction when pain is reported again, and never lifts it', () => {
    const [first, again] = painEasings([
      report({ id: 'first', severity: 'severe' }),
      report({ id: 'again', reportedOn: '2027-01-08', severity: 'mild' }),
    ])

    expect(first?.until).toBe('2027-01-11')
    expect(again).toMatchObject({
      restriction: 'no-training',
      until: '2027-01-14',
      seeAProfessional: true,
      lengthens: 'first',
    })
  })

  it('says to stop and see a professional for severe pain, pain that changes how they move, in the chest, or that lasts a week', () => {
    const areas: PainArea[] = ['foot-ankle', 'knee', 'back', 'chest']
    const severities: PainSeverity[] = ['mild', 'moderate', 'severe']
    const told = areas.flatMap((area) =>
      severities.flatMap((severity) =>
        [false, true].map((changesMovement) => {
          const [easing] = painEasings([
            report({ area, severity, changesMovement }),
          ])
          const expected =
            severity === 'severe' || changesMovement || area === 'chest'
          return easing?.seeAProfessional === expected
        })
      )
    )
    const lasting = (days: readonly string[]) =>
      painEasings(
        days.map((day) =>
          report({ id: day, reportedOn: `2027-${day}`, severity: 'mild' })
        )
      ).map((each) => each.seeAProfessional)
    const week = lasting(['01-05', '01-07', '01-09', '01-11', '01-12'])
    // Each report after the last one's Restriction ended, yet the pain never went.
    const everyThirdDay = lasting(['01-05', '01-08', '01-11', '01-14'])

    expect(told.every(Boolean)).toBe(true)
    expect(week).toEqual([false, false, false, false, true])
    expect(everyThirdDay).toEqual([false, false, false, true])
  })

  it('changes only days after today, and only into what the Restriction allows', () => {
    const pained = { ...input(), painReports: [report()] }
    const plan = planSeason(input())

    const eased = easePain(pained, plan, 'knee', '2027-01-06')

    const dates = (eased?.changes ?? []).map(({ before }) => before.date)
    expect(dates.length).toBeGreaterThan(0)
    expect(dates.filter((date) => date <= '2027-01-06')).toEqual([])
    // Not only nothing new: no Workout after today breaks a rule at all.
    expect(
      checkPlan(pained, applied(plan, eased?.changes)).filter(
        ({ date }) => date > '2027-01-06'
      )
    ).toEqual([])
  })
})

// The plan with each change made, and each Week's totals moved by what it lost and gained.
const applied = (
  plan: SeasonPlan,
  changes: readonly PainChange[] = []
): SeasonPlan => {
  const swap = new Map(changes.map(({ before, after }) => [before, after]))
  const load = (w: Workout | null) =>
    w === null || w.kind === 'goal-event' ? 0 : w.trainingLoad
  const minutes = (w: Workout | null) =>
    w === null || w.kind === 'goal-event' ? 0 : w.minutes
  return {
    ...plan,
    phases: plan.phases.map((phase) => ({
      ...phase,
      weeks: phase.weeks.map((week) => {
        const mine = changes.filter(({ before }) =>
          week.workouts.includes(before)
        )
        const moved = (of: (w: Workout | null) => number) =>
          mine.reduce(
            (total, { before, after }) => total + of(after) - of(before),
            0
          )
        return {
          ...week,
          workouts: week.workouts.flatMap((w) => {
            const after = swap.has(w) ? swap.get(w) : w
            return after === null || after === undefined ? [] : [after]
          }),
          trainingLoad: week.trainingLoad + moved(load),
          minutes: week.minutes + moved(minutes),
        }
      }),
    })),
  }
}
