import { type Day, dayNumber, dayOf } from './days'
import type { EnduranceSport, PlanInput } from './inputs'
import { easyOf } from './pain'
import { type Reason, reason, type SeasonPlan, type Workout } from './plan'
import { EASY_AIM_MINUTES, EASY_LEAST_MINUTES } from './rules'

/*
 * Recovery from a race, sized to how long it took rather than to the
 * distance planned, since a slower marathon costs more. Pfitzinger and Douglas
 * give a marathon about two weeks of easy running before hard training, built
 * back with short runs; the numbers are our conservative choice within that,
 * to revisit with the owner's first season.
 */

/** A Goal Event the Athlete raced: its Sport, its day and how long it took. */
export interface Race {
  readonly goalEventId: string
  readonly sport: EnduranceSport
  readonly date: Day
  readonly durationSeconds: number
}

// Easy days in the race's Sport for each hour raced: about two weeks after a 3:30 marathon, a week after a 1:45 half.
export const RECOVERY_DAYS_PER_HOUR: Readonly<Record<EnduranceSport, number>> =
  {
    running: 4,
    cycling: 1.5,
  }
// Days without running for each hour run: 7 after a 3:30 marathon, 4 after a 1:45 half, 2 after a 10 km.
export const NO_RUNNING_DAYS_PER_HOUR = 2
export const RECOVERY_LEAST_DAYS = 2
export const RECOVERY_MOST_DAYS = 28

/** The days after a race that recover from it: no running until `noRunningUntil` after a run, short until `shortUntil`, and easy in its Sport until `until`. */
export interface RaceRecovery {
  readonly goalEventId: string
  readonly sport: EnduranceSport
  readonly until: Day
  readonly shortUntil: Day
  readonly noRunningUntil: Day | null
}

export const raceRecovery = (race: Race): RaceRecovery => {
  const hours = race.durationSeconds / 3600
  const days = (perHour: number) =>
    Math.min(
      RECOVERY_MOST_DAYS,
      Math.max(RECOVERY_LEAST_DAYS, Math.ceil(hours * perHour))
    )
  const raced = dayNumber(race.date)
  const easy = days(RECOVERY_DAYS_PER_HOUR[race.sport])
  return {
    goalEventId: race.goalEventId,
    sport: race.sport,
    until: dayOf(raced + easy),
    // The first half builds back from the shortest easy session, as a reverse taper does.
    shortUntil: dayOf(raced + Math.ceil(easy / 2)),
    noRunningUntil:
      race.sport === 'running'
        ? dayOf(raced + days(NO_RUNNING_DAYS_PER_HOUR))
        : null,
  }
}

export interface RecoveredRace {
  readonly recovery: RaceRecovery
  readonly changes: readonly {
    readonly before: Workout
    readonly after: Workout | null
  }[]
  readonly reasons: readonly Reason[]
}

/**
 * The changes that make the days after a race recover from it, from
 * tomorrow on: in its Sport, a run in the days without running is taken
 * out, and every hard, long or longer easy session becomes an easy one no
 * longer than the shortest easy session in the first half of the recovery,
 * and than the plan's usual easy session after it. A Goal Event and the days of
 * a later one's Taper stay as the Season Plan weighed them, and the other
 * Sport and strength are left as they are.
 */
export const recoverFromRace = (
  input: PlanInput,
  plan: SeasonPlan,
  race: Race,
  today: Day
): RecoveredRace => {
  const recovery = raceRecovery(race)
  const first = Math.max(dayNumber(race.date), dayNumber(today)) + 1
  const last = dayNumber(recovery.until)
  const noRunning =
    recovery.noRunningUntil === null ? -1 : dayNumber(recovery.noRunningUntil)
  const short = dayNumber(recovery.shortUntil)
  const why = reason('recovering', {
    goalEvent: race.goalEventId,
    until: recovery.until,
  })
  const changes = plan.phases
    .filter(({ kind }) => kind !== 'taper')
    .flatMap(({ weeks }) => weeks.flatMap((week) => week.workouts))
    .flatMap((workout): RecoveredRace['changes'] => {
      const n = dayNumber(workout.date)
      if (n < first || n > last) return []
      if (workout.kind === 'goal-event' || workout.kind === 'strength')
        return []
      if (workout.sport !== race.sport) return []
      if (n <= noRunning) return [{ before: workout, after: null }]
      const most =
        n <= short ? EASY_LEAST_MINUTES : EASY_AIM_MINUTES[race.sport]
      if (workout.kind === 'easy' && workout.minutes <= most) return []
      const minutes = Math.min(workout.minutes, most)
      return [
        {
          before: workout,
          after: easyOf(input, workout, workout.sport, minutes, [why]),
        },
      ]
    })
  return {
    recovery,
    changes,
    reasons: [
      reason('race-recovery', {
        goalEvent: race.goalEventId,
        sport: race.sport,
        minutes: Math.round(race.durationSeconds / 60),
        shortUntil: recovery.shortUntil,
        until: recovery.until,
        ...(recovery.noRunningUntil === null
          ? {}
          : { noRunningUntil: recovery.noRunningUntil }),
      }),
    ],
  }
}
