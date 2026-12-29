import type { PlannedExercise, PlannedReason } from '@repo/contracts'
import {
  dateOfExample,
  DRAFT_APPROVAL_EXAMPLES,
  type ExamplePlan,
  exampleOf,
} from '@repo/contracts/draft-approval-examples'
import { describe, expect, it } from 'vitest'

import { dateOf } from './days'
import { approving, type Trained } from './kept-days'
import type { PlanRow } from './rows'

const add = <T>(parts: T[], part: T) => parts.push(part) - 1

// The plan as TrainWise sends it and the phone keeps it, each Workout's key as its ID.
const rowOf = (plan: ExamplePlan, id: string): PlanRow => {
  const exerciseLists: PlannedExercise[][] = []
  const reasons: PlannedReason[] = []
  // The last Workouts' bands come first, and only a step with others names its own.
  const paces = plan.phases
    .flatMap(({ weeks }) => weeks.flatMap(({ workouts }) => workouts))
    .reduceRight<number[]>(
      (found, { pace }) =>
        pace === undefined || found.includes(pace) ? found : [...found, pace],
      []
    )
  const phases = plan.phases.map((phase) => ({
    ...phase,
    weeks: phase.weeks.map((week) => ({
      ...week,
      kind: 'loading',
      reasons: week.reasons.map((code) => add(reasons, { code, params: {} })),
      workouts: week.workouts.map((workout) => {
        const { key, kind, sport, minutes, trainingLoad } = workout
        const { pace, exercise, aim, byLoad, limit } = workout
        return {
          id: key,
          date: dateOfExample(workout),
          kind,
          sport,
          template: null,
          minutes,
          trainingLoad,
          goalEventId: null,
          intervals: null,
          zone: null,
          ...(pace === undefined ? {} : { steps: [paces.indexOf(pace)] }),
          ...(exercise === undefined
            ? {}
            : {
                exerciseList: add(exerciseLists, [
                  {
                    exercise,
                    sets: 3,
                    reps: 6,
                    seconds: null,
                    eachSide: false,
                    restSeconds: 90,
                    kilograms: null,
                    repsInReserve: 2,
                  },
                ]),
              }),
          ...(aim === undefined
            ? {}
            : {
                reasons: [
                  add(reasons, { code: 'purpose', params: { aim } }),
                  ...(byLoad === undefined
                    ? []
                    : [add(reasons, { code: 'week-load', params: {} })]),
                  ...(limit === undefined ? [] : [add(reasons, limit)]),
                ],
              }),
        }
      }),
    })),
  }))
  return {
    id,
    basedOnId: null,
    draftedAt: new Date(0),
    approved: false,
    approvedAt: null,
    startsOn: plan.startsOn,
    phases,
    exerciseLists,
    steps: paces.map((_, at) => ({
      kind: 'steady',
      intensity: 'endurance',
      ...(at === 0 ? {} : { targets: at }),
    })),
    targets: paces.map((low) => ({
      sport: 'running',
      intensity: 'endurance',
      zone: 2,
      pace: { low, high: low + 30 },
    })),
    reasons,
    tradeOffs: [],
    changes: [],
    format: null,
  }
}

const EVENING = new Date(2026, 11, 9, 23, 30)
const recorded = (
  startedAt: Date,
  match: Trained['match'] = { status: 'unmatched' }
): Trained => ({ startedAt, workoutId: null, match })
// Done long before, so it says only which Workout it carried out.
const carriedOut = (workoutId: string): Trained => ({
  startedAt: new Date(0),
  workoutId,
  match: { status: 'replaced', workoutId, comparison: null },
})

describe('approving a Draft on the phone', () => {
  // The backend asserts the same examples, in workers/api/src/draft-approval.spec.ts.
  it.each(DRAFT_APPROVAL_EXAMPLES)(
    '$name',
    ({ current, draft, approved, today, trainedToday, done }) => {
      const shown = approving(
        rowOf(draft, 'draft'),
        rowOf(current, 'current'),
        today,
        [
          ...done.map(carriedOut),
          ...(trainedToday ? [recorded(dateOf(today))] : []),
        ]
      )

      expect(exampleOf(shown, (id) => id)).toEqual(approved)
    }
  )

  it("fuels a Workout cut to today's hard one as long as that one", () => {
    const example = DRAFT_APPROVAL_EXAMPLES.find(({ name }) =>
      name.startsWith('cuts a longer easy Workout')
    )
    if (example === undefined) throw new Error('No example cuts a Workout.')
    const drink = { code: 'drink-during', when: 'during', params: {} }
    const draft = rowOf(example.draft, 'draft')

    const shown = approving(
      {
        ...draft,
        phases: draft.phases.map((phase) => ({
          ...phase,
          weeks: phase.weeks.map((week) => ({
            ...week,
            workouts: week.workouts.map((w) => ({ ...w, fuelling: [drink] })),
          })),
        })),
      },
      rowOf(example.current, 'current'),
      example.today,
      []
    )

    expect(
      shown.phases[0]?.weeks[0]?.workouts.map(({ fuelling }) => fuelling)
    ).toEqual([undefined, [drink]])
  })

  it.each<[string, boolean, Trained]>([
    ['an Activity today not matched yet', true, recorded(EVENING, null)],
    [
      'one the Athlete said was no training',
      false,
      recorded(EVENING, { status: 'not-training' }),
    ],
    ["yesterday's", false, recorded(new Date(2026, 11, 8, 23, 30))],
    [
      "one done before that carried out today's Workout",
      true,
      carriedOut('2026-12-09/0'),
    ],
  ])('counts %s as trained today: %s', (_, trained, activity) => {
    const example = DRAFT_APPROVAL_EXAMPLES.find(({ name }) =>
      name.startsWith("takes today's Workout out")
    )
    if (example === undefined) throw new Error('No example takes today out.')

    const shown = approving(
      rowOf(example.draft, 'draft'),
      rowOf(example.current, 'current'),
      example.today,
      [activity]
    )

    expect(exampleOf(shown, (id) => id)).toEqual(
      trained ? example.current : example.approved
    )
  })
})
