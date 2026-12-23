import type { PlannedExercise } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { whatChanged } from './changes'
import { comparePhase, compareWeek, draftReview } from './draft-compare'
import { phase, workout } from './fixtures'

const TODAY = '2026-12-02'

const exercise = (
  key: string,
  more: Partial<PlannedExercise> = {}
): PlannedExercise => ({
  exercise: key,
  sets: 3,
  reps: 6,
  seconds: null,
  eachSide: false,
  restSeconds: 180,
  kilograms: null,
  repsInReserve: 2,
  ...more,
})
const SQUAT = exercise('back-squat')
const DEADLIFT = exercise('romanian-deadlift')
const CALF = exercise('calf-raise')
const PLANK = exercise('plank', { reps: null, seconds: 40 })
const NORDIC = exercise('Nordic-Curl', {
  name: 'Nordic Curl',
  hevyTemplateId: 'nordic',
  sizedFrom: 'romanian-deadlift',
})
const PLANNED = [SQUAT, DEADLIFT, CALF, PLANK]

/** Four Weeks of Base with strength each Thursday, its exercises as `listOf` gives them for each Week. */
const plan = (
  listOf: (week: number) => readonly PlannedExercise[],
  /** What stands in front in `exerciseLists`, so a list has another place in each plan. */
  padding: readonly PlannedExercise[][] = []
) => {
  const base = phase('base', '2026-11-30', 4)
  return {
    phases: [
      {
        ...base,
        weeks: base.weeks.map((week, at) => {
          const [run, ride] = week.workouts
          const day = `2026-12-${String(3 + at * 7).padStart(2, '0')}`
          return {
            ...week,
            workouts: [
              ...(run === undefined ? [] : [run]),
              workout(day, 'strength', 45, {
                id: `gym-${at}`,
                exerciseList: padding.length + at,
              }),
              ...(ride === undefined ? [] : [ride]),
            ],
          }
        }),
      },
    ],
    exerciseLists: [
      ...padding,
      ...[0, 1, 2, 3].map((week) => [...listOf(week)]),
    ],
  }
}
const current = plan(() => PLANNED)
const swapped = plan(() => [SQUAT, NORDIC, CALF, PLANK])
const linesOf = (draft: ReturnType<typeof plan>, own?: ReadonlySet<string>) =>
  whatChanged(current, draft, TODAY, own)

const sessionWith = (template: string, third: string) => {
  const made = plan(() => [SQUAT, DEADLIFT, exercise(third), PLANK])
  return {
    ...made,
    phases: made.phases.map((each) => ({
      ...each,
      weeks: each.weeks.map((week) => ({
        ...week,
        workouts: week.workouts.map((session) =>
          session.sport === 'strength' ? { ...session, template } : session
        ),
      })),
    })),
  }
}

describe('a Draft that changes only strength exercises', () => {
  it('names the swap on its card, by the exercises themselves', () => {
    expect(linesOf(swapped)).toEqual([
      'Nordic Curl replaces Romanian deadlift in 4 strength workouts, from 3 December.',
    ])
    // The same exercises at another place in the Version's lists are no change.
    expect(linesOf(plan(() => PLANNED, [[NORDIC]]))[0]).toMatch(/^The same/)
  })

  it('says one that comes, goes, changes its sets or its place', () => {
    const only = (
      list: readonly PlannedExercise[],
      from: readonly PlannedExercise[] = PLANNED
    ) => linesOf(plan((week) => (week === 1 ? list : from)))
    expect(only([...PLANNED, NORDIC])).toEqual([
      'Adds Nordic Curl to your strength workout on Thu 10 Dec.',
    ])
    expect(only([SQUAT, DEADLIFT, CALF])).toEqual([
      'Takes plank out of your strength workout on Thu 10 Dec.',
    ])
    expect(only([{ ...SQUAT, sets: 4 }, DEADLIFT, CALF, PLANK])).toEqual([
      'Back squat is 4 × 6, was 3 × 6, in your strength workout on Thu 10 Dec.',
    ])
    expect(only([DEADLIFT, SQUAT, CALF, PLANK])).toEqual([
      'The exercises come in another order in your strength workout on Thu 10 Dec.',
    ])
  })

  it('counts the exercises once there are too many to name, and leaves them to the review', () => {
    const draft = plan(() => [
      exercise('split-squat'),
      NORDIC,
      exercise('single-leg-calf-raise'),
      exercise('side-plank'),
    ])

    expect(linesOf(draft)).toEqual([
      '4 exercises change in your strength workouts, from 3 December.',
    ])
    expect(draftReview(current, draft, TODAY).exercises).toHaveLength(4)
  })

  it('tells an Athlete whose marks change nothing that the plan stays the same', () => {
    expect(
      whatChanged(
        current,
        { ...current, changes: [{ kind: 'exercises' }] },
        TODAY
      )
    ).toEqual([
      'Your plan stays the same. The exercises you like and avoid change none of your workouts.',
    ])
  })

  it('leads from the review through each Week to the day, with what each exercise was', () => {
    const review = draftReview(current, swapped, TODAY)
    expect(review.days).toBe(4)
    expect(review.same).toEqual([{ name: 'Base', days: '4 days change' }])
    expect(review.exercises).toMatchObject([
      {
        name: 'Nordic Curl',
        sets: '3 × 6',
        was: 'was Romanian deadlift · 3 × 6',
        when: 'From 3 December · 4 workouts',
      },
    ])
    expect(
      comparePhase(current, swapped, 0, TODAY)?.weeks.map(({ note }) => note)
    ).toEqual(Array.from({ length: 4 }, () => '1 day changes'))
    const days = compareWeek(
      current,
      swapped,
      '2026-12-07',
      [],
      new Date(2026, 11, 2)
    )
    // The Workout itself stays, so only its exercises are shown as what they were.
    expect(days.filter(({ changed }) => changed)).toMatchObject([
      {
        day: '2026-12-10',
        workoutsChange: false,
        exercises: [{ name: 'Nordic Curl' }],
      },
    ])
  })

  it('says it drops the change the Athlete made to one Workout, apart from the rest', () => {
    const changed = plan((week) =>
      week === 1 ? [{ ...SQUAT, sets: 2 }, DEADLIFT, CALF, PLANK] : PLANNED
    )
    // Their change moved the Workout's load with it, which is no change of its own.
    const byHand = {
      ...changed,
      phases: changed.phases.map((each) => ({
        ...each,
        weeks: each.weeks.map((week) => ({
          ...week,
          workouts: week.workouts.map((session) =>
            session.id === 'gym-1' ? { ...session, trainingLoad: 30 } : session
          ),
        })),
      })),
    }
    const own = new Set(['gym-1'])

    expect(whatChanged(byHand, swapped, TODAY, own)).toEqual([
      'Drops the exercise changes you made on Thu 10 Dec.',
      'Nordic Curl replaces Romanian deadlift in 4 strength workouts, from 3 December.',
    ])
    expect(whatChanged(byHand, byHand, TODAY, own)[0]).toMatch(/^The same/)
  })

  it('names the jump that takes the split squat out in Build, though the session has another name', () => {
    expect(
      whatChanged(
        sessionWith('strength-endurance', 'split-squat'),
        sessionWith('strength-power', 'jump-squat'),
        TODAY
      )
    ).toEqual([
      'Jump squat replaces split squat in 4 strength workouts, from 3 December.',
    ])
  })
})
