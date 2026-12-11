import {
  PainArea as Areas,
  PainSeverity as Severities,
  painEasings as phoneEasings,
} from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { checkPlan } from './check'
import { goalEvent, input, workoutsOf } from './examples'
import type { PainArea, PainReport, PainSeverity } from './inputs'
import { easePain, type PainChange, painEasings } from './pain'
import { keepsTodayNoHarder } from './today'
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
    const eased = easePain(pained, planSeason(sore), 'knee', {
      date: '2027-01-04',
      begun: true,
    })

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

  it('keeps a race on today, only marked for the Athlete to confirm, and never lets it leave', () => {
    const race = goalEvent({ id: 'tune-up', date: '2027-01-09', priority: 'B' })
    const sore = input({ goalEvents: [goalEvent(), race] })
    const pained = {
      ...sore,
      painReports: [report({ severity: 'mild', reportedOn: '2027-01-09' })],
    }
    const plan = planSeason(sore)
    const today = { date: '2027-01-09', begun: false }

    const changes = (easePain(pained, plan, 'knee', today)?.changes ?? []).map(
      ({ before, after }) => ({ from: before, to: after })
    )
    const raced = changes.filter(({ from }) => from.kind === 'goal-event')

    expect(raced.map(({ to }) => to?.kind)).toEqual(['goal-event'])
    expect(keepsTodayNoHarder(plan, changes, today.date)).toBe(true)
    expect(
      keepsTodayNoHarder(
        plan,
        [{ from: raced[0]?.from ?? null, to: null }],
        today.date
      )
    ).toBe(false)
  })

  it('matches the copy the phone words its advice from, in @repo/contracts', () => {
    const each = Areas.options.flatMap((area) =>
      Severities.options.flatMap((severity) =>
        [false, true].map((changesMovement) => ({
          area,
          severity,
          changesMovement,
        }))
      )
    )
    // Every pair a day to a week and a day apart, so carrying on and lasting a week are both reached.
    const reported = each.flatMap((first) =>
      each.flatMap((second) =>
        [0, 2, 4, 6, 8].map((later) => [
          report({ ...first, id: 'first' }),
          report({
            ...second,
            id: 'second',
            reportedOn: `2027-01-${String(5 + later).padStart(2, '0')}`,
          }),
        ])
      )
    )
    const lasting = [0, 3, 6, 9].map((later) =>
      report({
        id: `day-${later}`,
        severity: 'mild',
        reportedOn: `2027-01-${String(5 + later).padStart(2, '0')}`,
      })
    )

    for (const reports of [...reported, lasting])
      expect(painEasings(reports)).toEqual(phoneEasings(reports))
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

    const eased = easePain(pained, plan, 'knee', {
      date: '2027-01-06',
      begun: true,
    })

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
