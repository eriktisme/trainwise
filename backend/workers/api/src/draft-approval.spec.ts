import {
  dateOfExample,
  DRAFT_APPROVAL_EXAMPLES,
  type DraftApprovalExample,
  type ExamplePlan,
  exampleOf,
  type ExampleWorkout,
} from '@repo/contracts/draft-approval-examples'
import { describe, expect, it } from 'vitest'

import { type SeasonPlanVersion, workoutIdOf } from '@/domain/contexts/planning'
import { approveSeasonPlan } from '@/domain/contexts/planning/app/season-plans'
import {
  daysBefore,
  withPastDays,
} from '@/domain/contexts/planning/domain/season-plan'
import {
  daysCovered,
  daysDecidedBy,
  keyedWorkoutsOf,
  plannedDaysOf,
} from '@/domain/contexts/planning/domain/workouts'
import { REPLACES_WITHIN_DAYS } from '@/domain/contexts/training'
import type { SeasonPlan, Workout } from '@/domain/engine'

import { seasonPlansForPhone } from './season-plans'

const ATHLETE = '0196a7a4-0000-7000-8000-000000000001'
const CURRENT = '0193a1b2-0000-7000-8000-000000000001'
const DRAFT = '0193a1b2-0000-7000-8000-000000000002'

const workoutOf = (example: ExampleWorkout): Workout => {
  const { key, kind, sport, minutes, trainingLoad } = example
  const { pace, exercise, aim, byLoad, limit } = example
  const shared = {
    key,
    kind,
    date: dateOfExample(example),
    sport,
    template: 'easy-run',
    minutes,
    trainingLoad,
    reasons: [
      { code: 'purpose', params: { aim } },
      ...(byLoad === undefined ? [] : [{ code: 'week-load', params: {} }]),
      ...(limit === undefined ? [] : [limit]),
    ],
  }
  if (kind === 'goal-event')
    return { ...shared, goalEventId: key.split('/race-')[1] } as Workout
  if (exercise !== undefined)
    return {
      ...shared,
      exercises: [
        {
          exercise,
          name: exercise,
          hevyTemplateId: null,
          sets: [{ reps: 6, seconds: null }],
          eachSide: false,
          restSeconds: 90,
          weight: null,
        },
      ],
    } as unknown as Workout
  return {
    ...shared,
    warmUp: null,
    main: {
      kind: 'steady',
      minutes,
      intensity: 'endurance',
      targets: {
        power: null,
        pace: pace === undefined ? null : { low: pace, high: pace + 30 },
        heartRate: null,
        zone: null,
      },
    },
    coolDown: null,
  } as unknown as Workout
}

const planOf = ({ startsOn, phases }: ExamplePlan) =>
  ({
    // Any engine that sends its strength reasons to the phone.
    engineVersion: '1.99.0',
    startsOn,
    tradeOffs: [],
    phases: phases.map((phase) => ({
      ...phase,
      reasons: [],
      weeks: phase.weeks.map((week) => ({
        ...week,
        kind: 'loading',
        ceiling: 400,
        target: week.trainingLoad,
        reasons: week.reasons.map((code) => ({ code, params: {} })),
        workouts: week.workouts.map(workoutOf),
      })),
    })),
  }) as unknown as SeasonPlan

const versionOf = (
  id: string,
  basedOnId: string | null,
  plan: ExamplePlan
): SeasonPlanVersion => ({
  id,
  basedOnId,
  engineVersion: '1.99.0',
  input: { startsOn: plan.startsOn } as SeasonPlanVersion['input'],
  plan: planOf(plan),
  draftedAt: new Date(0),
})

// Approves the Draft over the stores as Postgres keeps them, then sends the plan as the next Update does.
const approve = async (example: DraftApprovalExample) => {
  const versions = [
    versionOf(CURRENT, null, example.current),
    versionOf(DRAFT, CURRENT, example.draft),
  ]
  const approved = [CURRENT]
  const find = (id: string | undefined) =>
    versions.find((each) => each.id === id) ?? null
  // As plansDeciding reads them, the last approved first.
  const deciding = (from: string, until: string) =>
    daysDecidedBy(
      approved.toReversed().flatMap((id) => {
        const plan = find(id)?.plan
        if (plan === undefined) return []
        return [
          { id, startsOn: plan.startsOn, endsOn: daysCovered(plan).until },
        ]
      }),
      from,
      until
    ).flatMap(({ id, ...days }) => {
      const plan = find(id)?.plan
      return plan === undefined ? [] : [{ plan, ...days }]
    })
  const daysPlanned = async (from: string, until: string) =>
    deciding(from, until).flatMap(({ plan, ...days }) =>
      plannedDaysOf(ATHLETE, plan, days.from, days.until).map(({ date }) => ({
        date,
        workouts: keyedWorkoutsOf(plan).filter(
          ({ workout }) => workout.date === date
        ),
      }))
    )
  const answer = await approveSeasonPlan(
    {
      seasonPlans: {
        lock: async () => {},
        find: async (id) => find(id),
        current: async () => find(approved.at(-1)),
        newest: async () => versions.at(-1) ?? null,
        add: async (version) => {
          versions.push({ ...version, draftedAt: new Date(1) })
        },
        approve: async (id) => {
          approved.push(id)
        },
        decline: async () => {},
        declinedAt: async () => null,
        standingDecline: async () => null,
      },
      // Without Availability nothing is drafted on top.
      inputFor: async () => null,
      now: () => new Date(`${example.today}T12:00:00Z`),
      today: async () => example.today,
      todayDone: async () => example.trainedToday,
      daysPlanned,
      daysDoneAfter: async (today) =>
        (
          await daysPlanned(
            daysBefore(today, -1),
            daysBefore(today, -REPLACES_WITHIN_DAYS)
          )
        ).filter(({ workouts }) =>
          workouts.some(({ key }) => example.done.includes(key))
        ),
    },
    DRAFT
  )
  const current = find(approved.at(-1))
  if (answer.status !== 'accepted' || current === null)
    throw new Error('The Draft was not approved.')
  const plan = withPastDays(
    current.plan,
    deciding('0001-01-01', daysBefore(current.plan.startsOn, 1))
  )
  return seasonPlansForPhone(
    { current: { ...current, plan, approvedAt: new Date(2) }, draft: null },
    ATHLETE
  ).current
}

describe('approving a Draft on TrainWise', () => {
  // The app asserts the same examples, in mobile/src/plan/kept-days.spec.ts.
  it.each(DRAFT_APPROVAL_EXAMPLES)('$name', async (example) => {
    const sent = await approve(example)
    const keys = new Map(
      [example.current, example.draft]
        .flatMap(({ phases }) => phases.flatMap(({ weeks }) => weeks))
        .flatMap(({ workouts }) => workouts)
        .map(({ key }) => [workoutIdOf(ATHLETE, key), key])
    )

    expect(sent && exampleOf(sent, (id) => keys.get(id) ?? id)).toEqual(
      example.approved
    )
  })
})
