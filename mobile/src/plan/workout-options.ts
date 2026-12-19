type Dated = { readonly id?: string; readonly date: string }

/**
 * Whether a Workout can still change by hand: the last Update brought its
 * options, its day has not passed, and nothing has been done for it, nor,
 * for one of today, for any Workout of today, as TrainWise refuses those.
 */
export const canChange = (
  workout: Dated,
  {
    withOptions,
    today,
    done,
    week,
  }: {
    readonly withOptions: ReadonlySet<string>
    readonly today: string
    /** The IDs of the Workouts an Activity carried out. */
    readonly done: ReadonlySet<string>
    /** The Workouts of its Week. */
    readonly week: readonly Dated[]
  }
): boolean =>
  workout.id !== undefined &&
  withOptions.has(workout.id) &&
  workout.date >= today &&
  !done.has(workout.id) &&
  (workout.date !== today ||
    !week.some(
      ({ id, date }) => date === today && id !== undefined && done.has(id)
    ))
