import type {
  PlannedExercise,
  PlannedReason,
  PlannedStep,
  PlannedWorkout,
  StepTargets,
} from '@repo/contracts'

import type * as schema from '@/db/schema'

import { addDays, dayOf } from './days'
import { bandsOf } from './workout-detail'
import { totalOf } from './workout-size'

type PlanRow = typeof schema.seasonPlanVersions.$inferSelect

/** As far as an Activity may stand in for a Workout, as TrainWise reads it. */
const REPLACES_WITHIN_DAYS = 7

/** An Activity, as far as it says what the Athlete trained and when. */
export type Trained = Pick<
  typeof schema.activities.$inferSelect,
  'startedAt' | 'workoutId' | 'match'
>

// The same session in place, of its own kind or made easy, never heavier nor longer.
const noHeavier = (from: PlannedWorkout, to: PlannedWorkout) =>
  to.kind !== 'goal-event' &&
  to.sport === from.sport &&
  (to.kind === from.kind || to.kind === 'easy') &&
  (to.trainingLoad ?? 0) <= (from.trainingLoad ?? 0) &&
  (to.minutes ?? 0) <= (from.minutes ?? 0)

// Why an easy Workout is as long as it is, which no longer holds once it is cut.
const LENGTH_CODES = new Set(['week-load', 'shortest-session', 'run-capped'])

// Whether the time off a Draft's Workout says its day falls in rules out a Sport.
const rulesOut = (
  workout: PlannedWorkout,
  sport: string,
  reasons: PlanRow['reasons']
) =>
  (workout.reasons ?? []).some((at) => {
    const { code, params } = reasons?.[at] ?? {}
    return (
      (code === 'restriction' &&
        sport === 'running' &&
        params?.restriction !== 'easy-only') ||
      (code === 'sports-still-possible' &&
        !`${params?.sports}`.split(',').includes(sport))
    )
  })

// An easy Workout in the place of today's one that gives way, cut to its minutes, as TrainWise's `easyFor` does; its one step has no minutes of its own.
const easyFor = (
  from: PlannedWorkout,
  easy: PlannedWorkout,
  reasons: PlanRow['reasons']
): PlannedWorkout | undefined => {
  if (easy.kind !== 'easy') return undefined
  const minutes = from.minutes ?? 0
  const { fuelling: _, ...unfuelled } = easy
  const cut =
    easy.minutes === null || easy.minutes <= minutes
      ? easy
      : {
          ...unfuelled,
          minutes,
          trainingLoad: Math.round(
            ((easy.trainingLoad ?? 0) * minutes) / easy.minutes
          ),
          // Fuelling follows minutes alone, the same for a run and a ride, so today's own is right.
          ...(from.fuelling === undefined ? {} : { fuelling: from.fuelling }),
          ...(easy.reasons === undefined
            ? {}
            : {
                reasons: easy.reasons.filter(
                  (at) => !LENGTH_CODES.has(reasons?.[at]?.code ?? '')
                ),
              }),
        }
  return (cut.trainingLoad ?? 0) <= (from.trainingLoad ?? 0)
    ? { ...cut, id: from.id }
    : undefined
}

/**
 * Today as approving the Draft leaves it while the Athlete has not trained,
 * by TrainWise's rule, `todayAsDrafted`: a Workout the Draft leaves out goes,
 * one it plans no heavier takes the Draft's form, a hard one gives way to an
 * easy one of its Sport, cut to its minutes, or, with no Workout left for its
 * Sport, to one of another Sport or to none, as an easy or long one does in a
 * Sport time off rules out today, and only easy ones arrive, within the
 * Training Load and minutes today held. A Goal Event stays.
 */
const todayAsDrafted = (
  planned: readonly PlannedWorkout[],
  drafted: readonly PlannedWorkout[],
  reasons: PlanRow['reasons']
): PlannedWorkout[] => {
  const held = new Set(planned.map(({ id }) => id))
  // A hard one, and an easy or long one in a Sport today's time off rules out.
  const givesWay = ({ kind, sport }: PlannedWorkout) =>
    kind === 'hard' ||
    ((kind === 'easy' || kind === 'long') &&
      drafted.some((each) => rulesOut(each, sport, reasons)))
  // The Draft's Workouts one may still give way to: not one in the place of a Workout of today that stays.
  const left = new Set(
    drafted.filter(
      ({ id }) =>
        id !== undefined &&
        planned.every((each) => each.id !== id || givesWay(each))
    )
  )
  const placed = new Map<PlannedWorkout, PlannedWorkout>()
  for (const workout of planned) {
    const as = drafted.find(({ id }) => id !== undefined && id === workout.id)
    if (as === undefined || !noHeavier(workout, as)) continue
    placed.set(workout, as)
    left.delete(as)
  }
  const inSport = (sport: string) =>
    [...left].some((each) => each.sport === sport)
  const giveWay = (sameSport: boolean) => {
    for (const workout of planned) {
      const { id, sport } = workout
      if (id === undefined || placed.has(workout) || !givesWay(workout))
        continue
      if (!sameSport && inSport(sport)) continue
      for (const other of left) {
        const easy = easyFor(workout, other, reasons)
        if (easy === undefined || (other.sport === sport) !== sameSport)
          continue
        placed.set(workout, easy)
        left.delete(other)
        break
      }
    }
  }
  // The same Sport first for each, so none loses its own Sport's easy Workout to another.
  giveWay(true)
  giveWay(false)
  const stays = planned.flatMap((workout) => {
    // One from an API older than IDs has nothing to find it by, so it stays.
    if (workout.kind === 'goal-event' || workout.id === undefined)
      return [workout]
    const as = placed.get(workout)
    if (as !== undefined) return [as]
    if (drafted.every(({ id }) => id !== workout.id)) return []
    return givesWay(workout) && !inSport(workout.sport) ? [] : [workout]
  })
  return drafted
    .filter(
      (each) => left.has(each) && !held.has(each.id) && each.kind === 'easy'
    )
    .reduce((day, workout) => {
      const next = [...day, workout]
      return totalOf(next, 'load') <= totalOf(planned, 'load') &&
        totalOf(next, 'minutes') <= totalOf(planned, 'minutes')
        ? next
        : day
    }, stays)
}

const endOf = ({ phases, startsOn }: PlanRow) =>
  phases.at(-1)?.endsOn ?? startsOn

/**
 * The days approving a Draft keeps as the current Season Plan has them, by
 * TrainWise's rule: every day it covers up to today, and every day before the
 * Draft's first, which the Draft never plans, so the plan keeps its past, and
 * a later day within a week holding a Workout an Activity carried out. Today
 * takes what `todayAsDrafted` allows until the Athlete trained, matched or not.
 */
const daysKept = (
  current: PlanRow,
  draft: PlanRow,
  today: string,
  trained: readonly Trained[]
): Map<string, PlannedWorkout[]> => {
  const draftStartsOn = draft.startsOn
  const done = new Set(trained.flatMap(({ workoutId }) => workoutId ?? []))
  const workouts = current.phases.flatMap((phase) =>
    phase.weeks.flatMap((week) => week.workouts)
  )
  const endsOn = endOf(current)
  const kept = new Map<string, PlannedWorkout[]>()
  const keep = (day: string) =>
    kept.set(
      day,
      workouts.filter(({ date }) => date === day)
    )
  for (
    let day = current.startsOn;
    (day <= today || day < draftStartsOn) && day <= endsOn;
    day = addDays(day, 1)
  )
    keep(day)
  const last = addDays(today, REPLACES_WITHIN_DAYS)
  for (const { date, id } of workouts)
    if (date > today && date <= last && id !== undefined && done.has(id))
      keep(date)
  const planned = kept.get(today)
  // TrainWise eases only a day the Draft plans, so one that starts tomorrow leaves today as it is.
  if (planned === undefined || today < draftStartsOn) return kept
  const trainedToday =
    planned.some(({ id }) => id !== undefined && done.has(id)) ||
    trained.some(
      ({ startedAt, match }) =>
        dayOf(startedAt) === today && match?.status !== 'not-training'
    )
  if (!trainedToday)
    kept.set(
      today,
      todayAsDrafted(
        planned,
        draft.phases.flatMap(({ weeks }) =>
          weeks.flatMap((week) =>
            week.workouts.filter(({ date }) => date === today)
          )
        ),
        draft.reasons
      )
    )
  return kept
}

const inWeek = (startsOn: string, date: string) =>
  startsOn <= date && date <= addDays(startsOn, 6)

const byDate = (a: { date: string }, b: { date: string }) =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : 0

// Gives each part its place, adding it the first time, as TrainWise sends a Version.
const placer = <T>() => {
  const all: T[] = []
  const places = new Map<string, number>()
  return {
    all,
    placeOf: (part: T): number => {
      const key = JSON.stringify(part)
      const known = places.get(key)
      if (known !== undefined) return known
      places.set(key, all.length)
      all.push(part)
      return all.length - 1
    },
  }
}

/**
 * The Draft with each kept day as the current Season Plan has it, as
 * TrainWise approves it: each kept Workout under its ID, each Week's Training
 * Load and minutes moved by what it lost and kept, a Week a kept day changed
 * without its reasons, and the steps, exercises and reasons each Workout names
 * placed again in the order TrainWise sends them.
 */
export const keepingDays = (
  draft: PlanRow,
  current: PlanRow,
  kept: ReadonlyMap<string, readonly PlannedWorkout[]>
): PlanRow => {
  const weeks = draft.phases.flatMap((phase) => phase.weeks)
  const firstMonday = weeks[0]?.startsOn ?? draft.startsOn
  // The current plan's Weeks before the Draft's first, which the Draft never plans, so they stay whole.
  const past = current.phases
    .map((phase) => ({
      ...phase,
      endsOn:
        phase.endsOn < firstMonday ? phase.endsOn : addDays(firstMonday, -1),
      weeks: phase.weeks.filter((week) => week.startsOn < firstMonday),
    }))
    .filter((phase) => phase.weeks.length > 0)
  const days = new Map(
    [...kept].filter(([date]) =>
      weeks.some((week) => inWeek(week.startsOn, date))
    )
  )
  if (days.size === 0 && past.length === 0) return draft
  // A kept today may hold the Draft's own Workouts, whose parts are the Draft's.
  const fromCurrent = new Set(
    current.phases.flatMap((phase) =>
      phase.weeks.flatMap((week) => week.workouts)
    )
  )
  const sourceOf = (workout: PlannedWorkout) =>
    fromCurrent.has(workout) ? current : draft
  const lists = placer<PlannedExercise[]>()
  const steps = placer<PlannedStep>()
  const reasons = placer<PlannedReason>()
  const targets = placer<StepTargets>()
  const first = new Map<string, number>()
  const targetsOf = (bands: StepTargets): number => {
    const at = targets.placeOf(bands)
    const kind = `${bands.sport}:${bands.intensity}`
    if (!first.has(kind)) first.set(kind, at)
    return at
  }
  const ownSteps = (workout: PlannedWorkout) => {
    const from = sourceOf(workout)
    return (workout.steps ?? []).flatMap((at) => {
      const step = from.steps[at]
      return step === undefined
        ? []
        : [{ step, bands: bandsOf(workout.sport, step, from.targets) }]
    })
  }
  const placed = (workout: PlannedWorkout): PlannedWorkout => {
    const from = sourceOf(workout)
    const list =
      workout.exerciseList === undefined
        ? undefined
        : from.exerciseLists[workout.exerciseList]
    return {
      ...workout,
      ...(list === undefined ? {} : { exerciseList: lists.placeOf([...list]) }),
      ...(workout.steps === undefined
        ? {}
        : {
            steps: ownSteps(workout).map(({ step, bands }) => {
              const { targets: _, ...shared } = step
              const own = bands === undefined ? undefined : targetsOf(bands)
              return steps.placeOf(
                own === undefined ||
                  own === first.get(`${workout.sport}:${step.intensity}`)
                  ? shared
                  : { ...shared, targets: own }
              )
            }),
          }),
      ...(workout.reasons === undefined
        ? {}
        : {
            reasons: workout.reasons.flatMap((at) => {
              const reason = from.reasons?.[at]
              return reason === undefined ? [] : [reasons.placeOf(reason)]
            }),
          }),
    }
  }
  // A day as each Version holds it, its parts read from that Version, so the same day compares the same.
  const sessionsOf = (workouts: readonly PlannedWorkout[]) =>
    JSON.stringify(
      workouts.map((workout) => {
        const from = sourceOf(workout)
        return {
          ...workout,
          // Where a step's bands stand differs between Versions, so only the bands compare.
          steps: ownSteps(workout).map(({ step, bands }) => ({
            step: { ...step, targets: undefined },
            bands,
          })),
          reasons: workout.reasons?.map((at) => from.reasons?.[at]),
          exerciseList:
            workout.exerciseList === undefined
              ? undefined
              : from.exerciseLists[workout.exerciseList],
        }
      })
    )
  const draftWorkouts = draft.phases.flatMap((phase) =>
    phase.weeks.flatMap((week) => week.workouts)
  )
  const changedDays = new Set(
    [...days]
      .filter(
        ([date, workouts]) =>
          sessionsOf(workouts) !==
          sessionsOf(draftWorkouts.filter((w) => w.date === date))
      )
      .map(([date]) => date)
  )
  const laidOut = [
    ...past.map((phase) => ({
      phase,
      from: current,
      rebuilt: phase.weeks.map((week) => ({
        week,
        lost: [],
        back: [],
        workouts: [...week.workouts],
        changed: false,
      })),
    })),
    ...draft.phases.map((phase) => ({
      phase,
      from: draft,
      rebuilt: phase.weeks.map((week) => {
        const lost = week.workouts.filter((w) => days.has(w.date))
        const back = [...days]
          .filter(([date]) => inWeek(week.startsOn, date))
          .flatMap(([, workouts]) => workouts)
        const changed = [...changedDays].some((date) =>
          inWeek(week.startsOn, date)
        )
        // Stable, so each day keeps its Workouts' order.
        const workouts = [
          ...week.workouts.filter((w) => !days.has(w.date)),
          ...back,
        ]
        workouts.sort(byDate)
        return { week, lost, back, workouts, changed }
      }),
    })),
  ]
  // As TrainWise sends a Version, the first bands for each Sport and intensity are its last Workouts', read from the end, as Hermes has no toReversed.
  const all = laidOut.flatMap(({ rebuilt }) =>
    rebuilt.flatMap(({ workouts }) => workouts)
  )
  for (let at = all.length - 1; at >= 0; at -= 1) {
    const workout = all[at]
    if (workout !== undefined)
      for (const { bands } of ownSteps(workout))
        if (bands !== undefined) targetsOf(bands)
  }
  const placedPhases = laidOut.map(({ phase, from, rebuilt }) => ({
    ...phase,
    weeks: rebuilt.map(
      ({
        week: { reasons: weekReasons, ...week },
        lost,
        back,
        workouts,
        changed,
      }) => ({
        ...week,
        trainingLoad:
          week.trainingLoad - totalOf(lost, 'load') + totalOf(back, 'load'),
        minutes:
          week.minutes - totalOf(lost, 'minutes') + totalOf(back, 'minutes'),
        workouts: workouts.map(placed),
        // Every Week reason TrainWise sends says what the Week holds, judged on the Draft's Workouts, so a changed Week has none, as TrainWise sends it.
        ...(weekReasons === undefined || changed
          ? {}
          : {
              reasons: weekReasons.flatMap((at) => {
                const reason = from.reasons?.[at]
                return reason === undefined ? [] : [reasons.placeOf(reason)]
              }),
            }),
      })
    ),
  }))
  // A Phase the Draft carries on, such as Base approved in its middle, stays one, so its Weeks count on.
  const phases = placedPhases.reduce<typeof placedPhases>((joined, phase) => {
    const last = joined.at(-1)
    if (last === undefined || last.kind !== phase.kind)
      return [...joined, phase]
    return [
      ...joined.slice(0, -1),
      { ...last, endsOn: phase.endsOn, weeks: [...last.weeks, ...phase.weeks] },
    ]
  }, [])
  return {
    ...draft,
    startsOn:
      current.startsOn < draft.startsOn ? current.startsOn : draft.startsOn,
    phases,
    exerciseLists: lists.all,
    steps: steps.all,
    targets: targets.all,
    reasons: reasons.all,
  }
}

/**
 * The plan approving the Draft makes, as the Draft card shows and describes
 * it before approval and the phone applies it after: the Draft itself for a
 * first plan or a new season after a gap, otherwise with the days `daysKept`
 * names kept.
 */
export const approving = (
  draft: PlanRow,
  current: PlanRow | undefined,
  today: string,
  trained: readonly Trained[]
): PlanRow =>
  current === undefined || endOf(current) < addDays(draft.startsOn, -1)
    ? draft
    : keepingDays(draft, current, daysKept(current, draft, today, trained))
