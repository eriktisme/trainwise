import type {
  PlannedWorkout,
  SeasonPlans,
  SeasonPlanVersion as PhoneVersion,
} from '@repo/contracts'

import type {
  SeasonPlanVersion,
  SeasonPlansNow,
} from '@/domain/contexts/planning'
import type { Step, Workout } from '@/domain/engine'

const zoneOf = (step: Step): number | null => step.targets.zone?.number ?? null

const workoutForPhone = (workout: Workout): PlannedWorkout => {
  if (workout.kind === 'goal-event')
    return {
      date: workout.date,
      sport: workout.sport,
      kind: workout.kind,
      template: null,
      minutes: null,
      trainingLoad: null,
      goalEventId: workout.goalEventId,
      intervals: null,
      zone: null,
    }
  const shared = {
    date: workout.date,
    sport: workout.sport,
    kind: workout.kind,
    template: workout.template,
    minutes: workout.minutes,
    trainingLoad: workout.trainingLoad,
    goalEventId: null,
  }
  if (workout.kind === 'strength')
    return { ...shared, intervals: null, zone: null }
  const { main } = workout
  return 'repeats' in main
    ? {
        ...shared,
        intervals: { repeats: main.repeats, minutes: main.work.minutes },
        zone: zoneOf(main.work),
      }
    : { ...shared, intervals: null, zone: zoneOf(main) }
}

// Only what the screens show: the engine's input, reasons and step targets stay on the server.
const versionForPhone = (
  version: SeasonPlanVersion,
  approvedAt: Date | null
): PhoneVersion => ({
  id: version.id,
  basedOnId: version.basedOnId,
  draftedAt: version.draftedAt.toISOString(),
  approvedAt: approvedAt?.toISOString() ?? null,
  startsOn: version.plan.startsOn,
  phases: version.plan.phases.map((phase) => ({
    kind: phase.kind,
    startsOn: phase.startsOn,
    endsOn: phase.endsOn,
    weeks: phase.weeks.map((week) => ({
      startsOn: week.startsOn,
      kind: week.kind,
      trainingLoad: week.trainingLoad,
      minutes: week.minutes,
      workouts: week.workouts.map(workoutForPhone),
    })),
  })),
})

/** The current Season Plan and the Draft waiting, as an Update carries them to the phone. */
export const seasonPlansForPhone = ({
  current,
  draft,
}: SeasonPlansNow): SeasonPlans => ({
  current:
    current === null ? null : versionForPhone(current, current.approvedAt),
  draft: draft === null ? null : versionForPhone(draft, null),
})
