import { dayNumber, SHORT_WEEKDAYS, weekdayIndex } from './days'
import { exercisesOf } from './exercises'
import type {
  Exercise,
  ExerciseSet,
  IntervalSet,
  Reason,
  SeasonPlan,
  Step,
  Targets,
  Week,
  Workout,
} from './plan'

/*
 * The Season Plan as plain text, one Workout to a line, so a changed decision
 * reads as a short diff in review rather than a changed blob.
 */

const reasonText = ({ code, params }: Reason): string => {
  const parts = Object.entries(params).map(([key, value]) => `${key}=${value}`)
  return parts.length === 0 ? code : `${code}(${parts.join(' ')})`
}

export const reasonsText = (reasons: readonly Reason[]): string =>
  reasons.length === 0 ? '' : `  [${reasons.map(reasonText).join(', ')}]`

const pace = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

const targetsText = (targets: Targets): string => {
  const parts: string[] = []
  if (targets.power !== null)
    parts.push(`${targets.power.low}-${targets.power.high} W`)
  if (targets.pace !== null)
    parts.push(`${pace(targets.pace.low)}-${pace(targets.pace.high)}/km`)
  if (targets.heartRate !== null)
    parts.push(`${targets.heartRate.low}-${targets.heartRate.high} bpm`)
  if (targets.zone !== null)
    parts.push(
      targets.zone.name === null
        ? `Z${targets.zone.number}`
        : `Z${targets.zone.number} ${targets.zone.name}`
    )
  return parts.length === 0 ? 'by feel' : parts.join(' ')
}

const stepText = (step: Step): string =>
  `${step.minutes}' ${step.intensity} ${targetsText(step.targets)}`

const mainText = (main: Step | IntervalSet): string =>
  'repeats' in main
    ? `${main.repeats}x(${stepText(main.work)}${main.recovery === null ? '' : ` / ${stepText(main.recovery)}`})`
    : stepText(main)

const setText = (set: ExerciseSet): string =>
  set.reps === null ? `${set.seconds}s` : String(set.reps)

const exerciseText = (exercise: Exercise): string => {
  const sets = exercise.sets.map(setText)
  const same = sets.every((each) => each === sets[0])
  const weight =
    exercise.weight === null
      ? ''
      : exercise.weight.kind === 'kilograms'
        ? ` ${exercise.weight.kilograms} kg`
        : ` RIR${exercise.weight.reps}`
  return `${exercise.name} ${same ? `${sets.length}x${sets[0]}` : sets.join('/')}${exercise.eachSide ? ' each side' : ''}${weight} rest ${exercise.restSeconds}s`
}

export const workoutText = (workout: Workout): string => {
  const day = `${SHORT_WEEKDAYS[weekdayIndex(dayNumber(workout.date))]} ${workout.date}`
  if (workout.kind === 'goal-event')
    return `    ${day}  ${workout.sport.padEnd(8)} GOAL EVENT ${workout.goalEventId}${reasonsText(workout.reasons)}`
  const head = `    ${day}  ${workout.sport.padEnd(8)} ${workout.template.padEnd(20)} ${String(workout.minutes).padStart(3)}' load ${String(workout.trainingLoad).padStart(3)}`
  if (workout.kind === 'mobility')
    return `${head}  ${workout.exercises.map(exerciseText).join(', ')}${reasonsText(workout.reasons)}`
  if (workout.kind === 'strength') {
    const exercises = exercisesOf(workout)
    const text =
      exercises === null
        ? (workout.exercises as readonly string[])
        : exercises.map(exerciseText)
    return `${head}  ${text.join(', ')}${reasonsText(workout.reasons)}`
  }
  const steps = [
    workout.warmUp === null ? null : `wu ${stepText(workout.warmUp)}`,
    mainText(workout.main),
    workout.coolDown === null ? null : `cd ${stepText(workout.coolDown)}`,
  ].filter((part) => part !== null)
  return `${head}  ${steps.join(' | ')}${reasonsText(workout.reasons)}`
}

const weekText = (week: Week, number: number): string[] => [
  `  Week ${number} from ${week.startsOn}, ${week.kind}: load ${week.trainingLoad} (target ${week.target}, ceiling ${week.ceiling}), ${week.minutes} min${reasonsText(week.reasons)}`,
  ...week.workouts.map(workoutText),
]

export const renderPlan = (plan: SeasonPlan): string => {
  const lines = [
    `Season Plan, engine ${plan.engineVersion}, from ${plan.startsOn}`,
    ...plan.tradeOffs.map((each) => `Trade-off: ${reasonText(each)}`),
  ]
  let number = 0
  for (const phase of plan.phases) {
    lines.push(
      '',
      `${phase.kind.toUpperCase()} ${phase.startsOn} to ${phase.endsOn}, ${phase.weeks.length} weeks${reasonsText(phase.reasons)}`
    )
    for (const week of phase.weeks) {
      number += 1
      lines.push(...weekText(week, number))
    }
  }
  return `${lines.join('\n')}\n`
}
