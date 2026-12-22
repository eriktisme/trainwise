import type { PlannedExercise, PlannedReason } from '@repo/contracts'
import {
  dateOfExample,
  DRAFT_APPROVAL_EXAMPLES,
  type ExamplePlan,
  exampleOf,
} from '@repo/contracts/draft-approval-examples'
import { describe, expect, it } from 'vitest'

import { approving } from './kept-days'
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
        const { pace, exercise, aim } = workout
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
                reasons: [add(reasons, { code: 'purpose', params: { aim } })],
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

describe('approving a Draft on the phone', () => {
  // The backend asserts the same examples, in workers/api/src/draft-approval.spec.ts.
  it.each(DRAFT_APPROVAL_EXAMPLES)(
    '$name',
    ({ current, draft, approved, today, done }) => {
      const shown = approving(
        rowOf(draft, 'draft'),
        rowOf(current, 'current'),
        today,
        new Set(done)
      )

      expect(exampleOf(shown, (id) => id)).toEqual(approved)
    }
  )
})
