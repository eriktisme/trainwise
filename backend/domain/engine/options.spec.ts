import { describe, expect, it } from 'vitest'

import { codesOf, goalEvent, input, weeksOf, workoutsOf } from './examples'
import { optionsFor } from './options'
import type { Workout } from './plan'
import { planSeason } from './plan-season'

const plan = planSeason(input())
// Its second Week, Tuesday's hard run to Sunday's long run, seen on the Sunday before.
const week = weeksOf(plan)[1]
const SUNDAY_BEFORE = '2027-01-10'

const inWeek = (kind: Workout['kind']): Workout => {
  const found = week?.workouts.find((w) => w.kind === kind)
  if (found === undefined) throw new Error(`The Week has no ${kind} Workout.`)
  return found
}

const optionsOf = (workout: Workout, today = SUNDAY_BEFORE) =>
  optionsFor(input(), plan, workout, today)

describe('the Workout Options', () => {
  it('offer a swap that keeps every rule, and leave out each move that breaks one, with why', () => {
    const hard = inWeek('hard')
    const options = optionsOf(hard)
    const offered = options.filter(({ violations }) => violations.length === 0)
    const toMonday = options.find(
      ({ kind, changes }) =>
        kind === 'move' && changes[0]?.to.date === '2027-01-11'
    )

    expect(offered.map(({ kind }) => kind)).toEqual([
      'swap',
      'swap',
      'swap',
      'swap',
      'ease',
    ])
    expect(codesOf(toMonday?.violations ?? [])).toEqual([
      'hard-days-together',
      'rest-day',
    ])
    const [swap] = offered
    expect(swap?.changes.map(({ to }) => [to.kind, to.date])).toEqual([
      ['hard', '2027-01-13'],
      ['easy', hard.date],
    ])
    expect(swap?.week).toEqual({
      trainingLoad: week?.trainingLoad,
      minutes: week?.minutes,
    })
  })

  it('shorten an easy session to two thirds, and a hard one to its Template’s shortest, taking it off the Week', () => {
    const easy = inWeek('easy')
    // The Week after, whose 52-minute tempo run is 7 minutes over its shortest.
    const hard = weeksOf(plan)[2]?.workouts.find((w) => w.kind === 'hard')
    const shorter = (w: Workout) =>
      optionsOf(w).find(({ kind }) => kind === 'shorten')

    const easier = shorter(easy)
    const hardShorter = shorter(hard as Workout)

    expect(easier?.changes[0]?.to).toMatchObject({ kind: 'easy', minutes: 35 })
    expect(hardShorter?.changes[0]?.to).toMatchObject({
      kind: 'hard',
      minutes: 45,
      main: { repeats: 1, work: { minutes: 20 } },
    })
    const loadOf = (w?: Workout) =>
      w === undefined || w.kind === 'goal-event' ? 0 : w.trainingLoad
    expect(easier?.week.trainingLoad).toBe(
      (week?.trainingLoad ?? 0) - loadOf(easy) + loadOf(easier?.changes[0]?.to)
    )
  })

  it('offer no shortening of fewer than 5 minutes, nor a swap with the same session', () => {
    // A 49-minute tempo run, whose Template's shortest is 45 minutes.
    const hard = inWeek('hard')
    const easyRuns = week?.workouts.flatMap((w) =>
      w.kind === 'easy' && w.template === 'easy-run' ? [w] : []
    )
    const [wednesday, saturday] = easyRuns ?? []

    expect(hard).toMatchObject({ minutes: 49 })
    expect(optionsOf(hard).some(({ kind }) => kind === 'shorten')).toBe(false)
    expect(saturday).toMatchObject({ minutes: wednesday?.minutes })
    expect(
      optionsOf(wednesday as Workout).some(
        ({ kind, changes }) => kind === 'swap' && changes[1]?.from === saturday
      )
    ).toBe(false)
  })

  it('ease a hard session into an easy one of its Sport, and offer nothing easier for an easy one', () => {
    const hard = inWeek('hard')

    const eased = optionsOf(hard).find(({ kind }) => kind === 'ease')

    expect(eased?.changes[0]?.to).toMatchObject({
      kind: 'easy',
      sport: hard.sport,
      template: 'easy-run',
      warmUp: null,
    })
    expect(codesOf(eased?.changes[0]?.to.reasons ?? [])).toContain('eased')
    expect(codesOf(eased?.changes[0]?.to.reasons ?? [])).not.toContain(
      'hard-session'
    )
    expect(optionsOf(inWeek('easy')).some(({ kind }) => kind === 'ease')).toBe(
      false
    )
  })

  it('ease strength to the shorter Template for the equipment the Athlete has now', () => {
    const withGym = input({
      availability: { ...input().availability, gymAccess: true },
      sports: ['running', 'cycling', 'strength'],
    })
    const gymPlan = planSeason(withGym)
    const strength = weeksOf(gymPlan)[1]?.workouts.find(
      (w) => w.kind === 'strength' && w.template === 'strength-endurance'
    )
    if (strength === undefined) throw new Error('No strength Workout.')
    const easedWith = (gymAccess: boolean) =>
      optionsFor(
        { ...withGym, availability: { ...withGym.availability, gymAccess } },
        gymPlan,
        strength,
        SUNDAY_BEFORE
      ).find(({ kind }) => kind === 'ease')?.changes[0]?.to

    expect(easedWith(true)).toMatchObject({ template: 'strength-maintenance' })
    expect(easedWith(false)).toMatchObject({
      template: 'bodyweight-maintenance',
    })
  })

  it('only move today’s Workout to a later day, change nothing before today, and never a Goal Event', () => {
    const hard = inWeek('hard')
    const saturday = week?.workouts.find((w) => w.date === '2027-01-16')
    const race = workoutsOf(plan).find((w) => w.kind === 'goal-event')

    const moves = optionsOf(saturday as Workout, '2027-01-13').filter(
      ({ kind }) => kind === 'move'
    )
    const fromToday = optionsOf(hard, hard.date)

    expect(fromToday.length).toBeGreaterThan(0)
    expect(
      fromToday.every(
        ({ kind, changes }) =>
          kind === 'move' && (changes[0]?.to.date ?? '') > hard.date
      )
    ).toBe(true)
    expect(optionsOf(hard, '2027-01-17')).toEqual([])
    expect(moves.map(({ changes }) => changes[0]?.to.date)).toEqual([
      '2027-01-14',
      '2027-01-15',
      '2027-01-17',
    ])
    expect(race?.date).toBe(goalEvent().date)
    expect(optionsOf(race as Workout, '2027-01-01')).toEqual([])
  })
})
