import type { Day } from './days'
import type { SeasonPlan, Workout } from './plan'

/** One Workout a change touches, as the plan has it and as it would be; null for one added or removed. */
export interface ChangeOfWorkout {
  readonly from: Workout | null
  readonly to: Workout | null
}

const sizeOf = (w: Workout) =>
  w.kind === 'goal-event'
    ? { load: 0, minutes: 0 }
    : { load: w.trainingLoad, minutes: w.minutes }

/** The same session in place, of its own kind or made easy, never heavier nor longer. */
export const noHeavier = (from: Workout, to: Workout): boolean =>
  from.kind !== 'goal-event' &&
  to.kind !== 'goal-event' &&
  to.sport === from.sport &&
  (to.kind === from.kind || to.kind === 'easy') &&
  to.date === from.date &&
  to.trainingLoad <= from.trainingLoad &&
  to.minutes <= from.minutes

/**
 * Whether changes keep `today`, a day nothing is done on yet, no harder: a
 * Goal Event of today stays, its reasons aside; any other Workout of today may only leave, for a later day or altogether, or be
 * replaced in place by the same session no heavier and no longer; only an easy Workout may
 * arrive; and today's Training Load and minutes never grow. The planning
 * context lets a change reach today only when this holds, and `easierDay`
 * offers only what it allows, so the two never drift apart.
 */
export const keepsTodayNoHarder = (
  plan: SeasonPlan,
  changes: readonly ChangeOfWorkout[],
  today: Day
): boolean => {
  for (const { from, to } of changes) {
    if (from?.date === today) {
      // A race stays on its day, at most marked for the Athlete to confirm.
      if (from.kind === 'goal-event') {
        if (
          to?.kind !== 'goal-event' ||
          to.goalEventId !== from.goalEventId ||
          to.date !== today
        )
          return false
        continue
      }
      if (to === null) continue
      if (to.date < today) return false
      if (to.date === today && !noHeavier(from, to)) return false
    } else if (to?.date === today && to.kind !== 'easy') return false
  }
  const onToday = (w: Workout | null): w is Workout => w?.date === today
  const total = (workouts: readonly Workout[], of: 'load' | 'minutes') =>
    workouts.reduce((sum, w) => sum + sizeOf(w)[of], 0)
  const before = plan.phases
    .flatMap((phase) => phase.weeks)
    .flatMap((week) => week.workouts)
    .filter(onToday)
  const left = changes.map(({ from }) => from).filter(onToday)
  const arrived = changes.map(({ to }) => to).filter(onToday)
  return (['load', 'minutes'] as const).every(
    (of) =>
      total(before, of) - total(left, of) + total(arrived, of) <=
      total(before, of)
  )
}
