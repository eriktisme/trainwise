import type {
  ExerciseChange,
  InputChange as PhoneInputChange,
  NotPlanned as PhoneNotPlanned,
  PlannedExercise,
  PlannedReason,
  PlannedStep,
  PlannedWorkout,
  SeasonPlans,
  SeasonPlanVersion as PhoneVersion,
  StepTargets,
} from '@repo/contracts'
import {
  Proposal as PhoneProposal,
  SEASON_PLAN_FORMAT,
  SEASON_PLAN_FORMAT_KNOWN_PARAMETER,
  SEASON_PLAN_FORMAT_PARAMETER,
  WEEK_REASONS_FOR_PHONE,
} from '@repo/contracts'

import { log } from '@/domain/platform/log'

import {
  type AthletesExerciseChange,
  type InputChange,
  keyedWorkoutsOf,
  type NotPlanned,
  type SeasonPlanVersion,
  type SeasonPlansNow,
  type WaitingProposal,
  workoutIdOf,
} from '@/domain/contexts/planning'
import {
  type EnduranceWorkout,
  type Exercise,
  exercisesOf,
  loadLimitOf,
  type Reason,
  type Step,
  type Week,
  type Workout,
  workoutFuelling,
} from '@/domain/engine'
import { isoInstant } from '@/domain/platform/time-zone'

const reasonForPhone = ({ code, params }: Reason): PlannedReason => ({
  code,
  params,
})

// Gives a reason its place in the Version's `reasons`, adding it the first time.
type ReasonOf = (reason: Reason) => number

// Before engine 1.5.0 a Workout had no purpose, and a Goal Event's reason carried its name, so those reasons stay on the server.
const reasonsForPhone = (
  workout: Workout,
  reasonOf: ReasonOf
): { reasons?: number[] } =>
  workout.reasons.some(({ code }) => code === 'purpose')
    ? { reasons: workout.reasons.map(reasonOf) }
    : {}

export const zoneOf = (step: Step): number | null =>
  step.targets.zone?.number ?? null

// The phone names a catalogue exercise itself and needs no Hevy ID; one from the Exercise List comes with its title.
export const exerciseForPhone = ({
  exercise,
  name,
  hevyTemplateId,
  sets,
  eachSide,
  restSeconds,
  weight,
  sizedFrom,
}: Exercise): PlannedExercise => ({
  ...(sizedFrom === undefined
    ? { exercise }
    : {
        // An older phone capitalises a key it does not know and reads its hyphens as spaces, so it shows the title.
        exercise: name.trim().replaceAll(/\s+/g, '-').slice(0, 64) || exercise,
        name: name.slice(0, 200),
        ...(hevyTemplateId === null ? {} : { hevyTemplateId }),
        sizedFrom,
      }),
  // Every set of a Template's exercise is alike, so the first speaks for all.
  sets: sets.length,
  reps: sets[0]?.reps ?? null,
  seconds: sets[0]?.seconds ?? null,
  eachSide,
  restSeconds,
  kilograms: weight?.kind === 'kilograms' ? weight.kilograms : null,
  repsInReserve: weight?.kind === 'reps-in-reserve' ? weight.reps : null,
})

// Gives a step its place in the Version's `steps`, adding it the first time, with its bands' place in `targets` when they are not the first for its Sport and intensity.
type StepOf = (workout: EnduranceWorkout, step: Step) => number

// Repeats are left to the Workout's `intervals`, so the steps of every set share one work step and one recovery.
const stepsOf = ({ warmUp, main, coolDown }: EnduranceWorkout): Step[] => {
  const middle =
    'repeats' in main
      ? [
          main.work,
          ...(main.recovery === null || main.repeats < 2
            ? []
            : [main.recovery]),
        ]
      : [main]
  return [warmUp, ...middle, coolDown].filter((step) => step !== null)
}

const stepsForPhone = (workout: EnduranceWorkout, stepOf: StepOf): number[] =>
  stepsOf(workout).map((step) => stepOf(workout, step))

const workoutForPhone = (
  workout: Workout,
  id: string,
  listOf: (exercises: readonly Exercise[]) => number,
  stepOf: StepOf,
  reasonOf: ReasonOf
): PlannedWorkout => {
  if (workout.kind === 'goal-event')
    return {
      id,
      date: workout.date,
      sport: workout.sport,
      kind: workout.kind,
      template: null,
      minutes: null,
      trainingLoad: null,
      goalEventId: workout.goalEventId,
      intervals: null,
      zone: null,
      ...reasonsForPhone(workout, reasonOf),
    }
  const shared = {
    id,
    date: workout.date,
    sport: workout.sport,
    kind: workout.kind,
    template: workout.template,
    minutes: workout.minutes,
    trainingLoad: workout.trainingLoad,
    goalEventId: null,
    ...reasonsForPhone(workout, reasonOf),
  }
  if (workout.kind === 'mobility')
    return {
      ...shared,
      intervals: null,
      zone: null,
      exerciseList: listOf(workout.exercises),
    }
  if (workout.kind === 'strength') {
    const exercises = exercisesOf(workout)
    return {
      ...shared,
      intervals: null,
      zone: null,
      ...(exercises === null ? {} : { exerciseList: listOf(exercises) }),
    }
  }
  const { main } = workout
  const steps = stepsForPhone(workout, stepOf)
  const fuelling = workoutFuelling(workout)
  const fuelled = fuelling.length === 0 ? {} : { fuelling }
  return 'repeats' in main
    ? {
        ...shared,
        intervals: { repeats: main.repeats, minutes: main.work.minutes },
        zone: zoneOf(main.work),
        steps,
        ...fuelled,
      }
    : { ...shared, intervals: null, zone: zoneOf(main), steps, ...fuelled }
}

const bandsOf = (sport: Workout['sport'], step: Step): StepTargets => {
  const { power, pace, heartRate } = step.targets
  return {
    sport,
    intensity: step.intensity,
    zone: zoneOf(step),
    ...(power === null ? {} : { power }),
    ...(pace === null ? {} : { pace }),
    ...(heartRate === null ? {} : { heartRate }),
  }
}

/*
 * A Version has a few hundred steps but a few dozen distinct ones, and nearly
 * all its bands depend only on Sport and intensity, so each is sent once.
 * Some Workouts were planned under older Thresholds, such as a day kept from
 * an earlier Version, or under newer ones, such as one a Proposal changed, so
 * the first for each Sport and intensity are its last Workouts', which an
 * older phone, reading only the first, shows, and only a step with other
 * bands names its own.
 */
const sharedParts = (workouts: readonly Workout[]) => {
  const lists: PlannedExercise[][] = []
  const listIndex = new Map<string, number>()
  const listOf = (exercises: readonly Exercise[]): number => {
    const list = exercises.map(exerciseForPhone)
    const key = JSON.stringify(list)
    const known = listIndex.get(key)
    if (known !== undefined) return known
    listIndex.set(key, lists.length)
    lists.push(list)
    return lists.length - 1
  }
  const targets: StepTargets[] = []
  const targetsIndex = new Map<string, number>()
  const firstTargets = new Map<string, number>()
  const targetsOf = (bands: StepTargets): number => {
    const key = JSON.stringify(bands)
    const known = targetsIndex.get(key)
    if (known !== undefined) return known
    targetsIndex.set(key, targets.length)
    const kind = `${bands.sport}:${bands.intensity}`
    if (!firstTargets.has(kind)) firstTargets.set(kind, targets.length)
    targets.push(bands)
    return targets.length - 1
  }
  for (const workout of workouts.toReversed())
    if (
      workout.kind !== 'strength' &&
      workout.kind !== 'mobility' &&
      workout.kind !== 'goal-event'
    )
      for (const step of stepsOf(workout))
        targetsOf(bandsOf(workout.sport, step))
  const steps: PlannedStep[] = []
  const stepIndex = new Map<string, number>()
  const stepOf: StepOf = ({ sport, minutes }, step) => {
    const own = targetsOf(bandsOf(sport, step))
    // A step that is the whole Workout leaves its minutes to it, so steady Workouts of any length share one.
    const sent: PlannedStep = {
      kind: step.kind,
      ...(step.minutes === minutes ? {} : { minutes: step.minutes }),
      intensity: step.intensity,
      ...(own === firstTargets.get(`${sport}:${step.intensity}`)
        ? {}
        : { targets: own }),
    }
    const key = JSON.stringify(sent)
    const known = stepIndex.get(key)
    if (known !== undefined) return known
    stepIndex.set(key, steps.length)
    steps.push(sent)
    return steps.length - 1
  }
  // Every Workout of a Week shares its purpose, and many share their day and effort, so each reason is sent once.
  const reasons: PlannedReason[] = []
  const reasonIndex = new Map<string, number>()
  const reasonOf: ReasonOf = (reason) => {
    const sent = reasonForPhone(reason)
    const key = JSON.stringify(sent)
    const known = reasonIndex.get(key)
    if (known !== undefined) return known
    reasonIndex.set(key, reasons.length)
    reasons.push(sent)
    return reasons.length - 1
  }
  return {
    workout: (workout: Workout, id: string) =>
      workoutForPhone(workout, id, listOf, stepOf, reasonOf),
    reason: reasonOf,
    parts: () => ({
      exerciseLists: lists,
      steps,
      targets,
      reasons,
    }),
  }
}

const WEEK_REASONS: ReadonlySet<string> = new Set(WEEK_REASONS_FOR_PHONE)

const atLeast = (version: string, least: readonly number[]): boolean => {
  const parts = version.split('.').map(Number)
  const at = least.findIndex((each, i) => (parts[i] ?? 0) !== each)
  return at === -1 || (parts[at] ?? 0) > (least[at] ?? 0)
}

// Before engine 1.19.0 a Week said it had no room for strength even when time off, a race or the hard-share cap kept it out, so its strength reasons stay on the server.
const STRENGTH_REASONS_FROM = [1, 19, 0]

// Only what the screens show: the engine's input, and the reasons of each Phase and the other reasons of each Week, stay on the server.
const weekReasonsForPhone = (
  reasons: readonly Reason[],
  reasonOf: ReasonOf,
  engineVersion: string
): { reasons?: number[] } => {
  const strength = atLeast(engineVersion, STRENGTH_REASONS_FROM)
  const shown = reasons.filter(
    ({ code }) =>
      WEEK_REASONS.has(code) && (strength || !code.startsWith('strength-'))
  )
  return shown.length === 0 ? {} : { reasons: shown.map(reasonOf) }
}

// A Version from an engine that kept no ceiling sends none, and the phone leaves the load rule to TrainWise.
const loadLimitForPhone = (week: Week): { loadLimit?: number } => {
  const limit = loadLimitOf(week)
  return Number.isFinite(limit) ? { loadLimit: limit } : {}
}

const versionForPhone = (
  version: SeasonPlanVersion,
  approvedAt: Date | null,
  athleteId: string
): PhoneVersion => {
  // In the same order the phases, weeks and workouts below walk them.
  const keyed = keyedWorkoutsOf(version.plan)
  const ids = keyed.map(({ key }) => workoutIdOf(athleteId, key))
  let next = 0
  const shared = sharedParts(keyed.map(({ workout }) => workout))
  const phases = version.plan.phases.map((phase) => ({
    kind: phase.kind,
    startsOn: phase.startsOn,
    endsOn: phase.endsOn,
    weeks: phase.weeks.map((week) => ({
      startsOn: week.startsOn,
      kind: week.kind,
      trainingLoad: week.trainingLoad,
      minutes: week.minutes,
      ...loadLimitForPhone(week),
      workouts: week.workouts.map((workout) =>
        shared.workout(workout, ids[next++] ?? '')
      ),
      ...weekReasonsForPhone(
        week.reasons,
        shared.reason,
        version.engineVersion
      ),
    })),
  }))
  return {
    id: version.id,
    basedOnId: version.basedOnId,
    draftedAt: isoInstant(version.draftedAt),
    approvedAt: approvedAt == null ? null : isoInstant(approvedAt),
    startsOn: version.plan.startsOn,
    phases,
    ...shared.parts(),
    tradeOffs: version.plan.tradeOffs.map(reasonForPhone),
    format: SEASON_PLAN_FORMAT,
  }
}

/**
 * Whether the phone, by its query, holds its Versions in the newest format
 * both it and this API keep. A phone older than formats names none and is
 * matched by IDs alone; one older than `seasonPlanFormatKnown` keeps this
 * API's. Any other format, newer after a rollback too, sends them again.
 */
export const holdsFormat = (
  query: Record<string, string | undefined>
): boolean => {
  const held = query[SEASON_PLAN_FORMAT_PARAMETER]
  if (held === undefined) return true
  const known = Number(
    query[SEASON_PLAN_FORMAT_KNOWN_PARAMETER] ?? SEASON_PLAN_FORMAT
  )
  return held === `${Math.min(SEASON_PLAN_FORMAT, known)}`
}

/** The Athlete's own changes to strength Workouts, each changed Exercise as a Version's are. */
export const exerciseChangesForPhone = (
  changes: readonly AthletesExerciseChange[]
): ExerciseChange[] =>
  changes.map(
    ({ workoutId, base, edits, changed, trainingLoad, changedAt }) => ({
      workoutId,
      base,
      exercises: [...edits],
      changed: changed.map(exerciseForPhone),
      trainingLoad,
      changedAt: isoInstant(changedAt),
    })
  )

/** The current Season Plan and the Draft waiting, as an Update carries them to the phone. */
export const seasonPlansForPhone = (
  { current, draft }: SeasonPlansNow,
  athleteId: string
): SeasonPlans => ({
  current:
    current === null
      ? null
      : versionForPhone(current, current.approvedAt, athleteId),
  draft:
    draft === null
      ? null
      : {
          ...versionForPhone(draft, null, athleteId),
          changes: draft.changes.map(changeForPhone),
        },
})

/** A change as the phone words it: its kind, and the name and days it names, nothing else of the input. */
export const changeForPhone = (
  change: InputChange & { readonly declinedBefore?: boolean }
): PhoneInputChange => ({
  kind: change.kind,
  ...('name' in change ? { name: change.name } : {}),
  ...('date' in change ? { date: change.date } : {}),
  ...('endsOn' in change ? { endsOn: change.endsOn } : {}),
  ...(change.declinedBefore === true ? { declinedBefore: true } : {}),
})

/** What the plan leaves out after a decline, as an Update carries it. */
export const notPlannedForPhone = (
  notPlanned: NotPlanned | null
): PhoneNotPlanned | null =>
  notPlanned === null
    ? null
    : {
        draftId: notPlanned.draftId,
        declinedAt: isoInstant(notPlanned.declinedAt),
        changes: notPlanned.changes.map(changeForPhone),
      }

/** The Proposals waiting for the Athlete, each Workout before by its ID and after as the phone shows it. */
export const proposalsForPhone = (
  waiting: readonly WaitingProposal[],
  athleteId: string
): PhoneProposal[] =>
  waiting.flatMap(({ proposal, changes }) => {
    const shared = sharedParts(
      changes.flatMap(({ after }) => (after === null ? [] : [after.workout]))
    )
    const sent = {
      id: proposal.id,
      seasonPlanId: proposal.draftedAgainstId,
      draftedAt: isoInstant(proposal.draftedAt),
      reasons: proposal.reasons.map(reasonForPhone),
      changes: changes.map(({ before, after }) => ({
        before: before === null ? null : workoutIdOf(athleteId, before),
        after:
          after === null
            ? null
            : shared.workout(after.workout, workoutIdOf(athleteId, after.key)),
      })),
    }
    // The Proposal's own reasons keep their name, so its Workouts' are `workoutReasons`.
    const { reasons: workoutReasons, ...parts } = shared.parts()
    const parsed = PhoneProposal.safeParse({
      ...sent,
      ...parts,
      workoutReasons,
    })
    if (parsed.success) return [parsed.data]
    // One the phone could not read would stop every Update it is in, so it is never sent; only where it broke the contract is logged.
    log({
      service: 'api',
      event: 'proposal not sent',
      proposalId: proposal.id,
      reason: parsed.error.issues
        .slice(0, 3)
        .map(({ path }) => path.join('.'))
        .join(' '),
    })
    return []
  })
