import type {
  PlannedExercise,
  PlannedPhase,
  PlannedReason,
  PlannedStep,
  PlannedWorkout,
  StepTargets,
} from '@repo/contracts'

import {
  formatDayOfYear,
  formatDuration,
  formatHeartRateRange,
  formatLongDay,
  formatPaceRange,
  formatPowerRange,
  formatWeekday,
} from '@/format/format'
import { sportLabel } from '@/ui/sport'

import { addDays, dateOf } from './days'
import {
  type DeliveryRow,
  lastWatchDay,
  notInHevyReason,
  notSentReason,
  type WatchContext,
  watchStatusOf,
} from './watch'
import { PHASE_NAMES } from './season'
import { type SeasonWeek, weeksOf } from './week'
import {
  reasonsOfWorkout,
  weekKindWords,
  type WorkoutReasonFacts,
  workoutReasonLines,
  workoutReasons,
} from './workout-reasons'

/** A Workout of the season, a strength one with its exercises. */
export type WeekWorkout = SeasonWeek['workouts'][number]

/** A Workout found by its ID, with the Week it sits in. */
export interface FoundWorkout {
  readonly workout: WeekWorkout
  readonly week: SeasonWeek
}

/** The Workout with this ID in a Version, or undefined when the Version has none. */
export const findWorkout = (
  {
    phases,
    exerciseLists,
  }: {
    readonly phases: readonly PlannedPhase[]
    readonly exerciseLists?: readonly (readonly PlannedExercise[])[]
  },
  id: string
): FoundWorkout | undefined => {
  for (const week of weeksOf(phases, exerciseLists)) {
    const workout = week.workouts.find((each) => each.id === id)
    if (workout !== undefined) return { workout, week }
  }
  return undefined
}

/**
 * A step as the screen shows it: its Version's shared step, with the
 * Workout's minutes and repeats and its own bands filled in.
 */
export interface WorkoutStep extends Omit<StepTargets, 'sport'> {
  readonly kind: string
  readonly minutes: number
  readonly repeats: number
}

/** What a Version holds once for all its Workouts' steps. */
export interface SharedSteps {
  readonly steps?: readonly PlannedStep[]
  readonly targets?: readonly StepTargets[]
}

/**
 * A step's bands: those at its own place in its Version's `targets`, or else
 * the first there for its Workout's Sport and its intensity.
 */
export const bandsOf = (
  sport: string,
  step: PlannedStep,
  targets: readonly StepTargets[] | undefined
): StepTargets | undefined =>
  step.targets === undefined
    ? targets?.find(
        (each) => each.sport === sport && each.intensity === step.intensity
      )
    : targets?.[step.targets]

/**
 * A run's or ride's steps, read from its Version: a set's work step repeats
 * `intervals.repeats` times and its recovery once fewer. Undefined when the
 * Workout or its Version came from an API older than steps.
 */
export const stepsOf = (
  workout: PlannedWorkout,
  { steps, targets }: SharedSteps
): WorkoutStep[] | undefined => {
  if (workout.steps === undefined || steps === undefined) return undefined
  const repeats = workout.intervals?.repeats ?? 1
  const shared = workout.steps.map((at) => steps[at])
  if (shared.some((step) => step === undefined)) return undefined
  return shared.flatMap((step) => {
    if (step === undefined) return []
    const minutes = step.minutes ?? workout.minutes
    if (minutes === null) return []
    const bands = bandsOf(workout.sport, step, targets)
    return [
      {
        kind: step.kind,
        minutes,
        repeats:
          step.kind === 'work'
            ? repeats
            : step.kind === 'recovery'
              ? repeats - 1
              : 1,
        intensity: step.intensity,
        zone: bands?.zone ?? null,
        ...(bands?.power === undefined ? {} : { power: bands.power }),
        ...(bands?.pace === undefined ? {} : { pace: bands.pace }),
        ...(bands?.heartRate === undefined
          ? {}
          : { heartRate: bands.heartRate }),
      },
    ]
  })
}

interface Effort {
  /** Out of 10, the scale athletes rate how hard something felt on. */
  readonly score: number
  /** The talk test, which needs no device. */
  readonly feel: string
  readonly name: string
  /** How high it stands in the intensity strip, 1 the easiest. */
  readonly level: number
}

// The Training Engine's intensities, as an effort a person can feel without a device.
const EFFORTS: Readonly<Record<string, Effort>> = {
  recovery: { score: 2, feel: 'very easy', name: 'easy', level: 1 },
  endurance: {
    score: 3,
    feel: 'easy enough to talk in full sentences',
    name: 'easy',
    level: 2,
  },
  tempo: {
    score: 5,
    feel: 'comfortably hard, talking in short sentences',
    name: 'tempo',
    level: 3,
  },
  'sweet-spot': {
    score: 7,
    feel: 'hard, a few words at a time',
    name: 'sweet spot',
    level: 4,
  },
  threshold: {
    score: 8,
    feel: 'very hard, a word or two at a time',
    name: 'threshold',
    level: 5,
  },
  vo2max: {
    score: 9,
    feel: 'close to all-out, no talking',
    name: 'hard',
    level: 6,
  },
}

// An intensity a newer engine added has no effort to give, so it is named and drawn midway.
const effortOf = (step: Pick<PlannedStep, 'intensity'>): Effort | undefined =>
  EFFORTS[step.intensity]

const effortName = (step: Pick<PlannedStep, 'intensity'>): string =>
  effortOf(step)?.name ?? step.intensity.replaceAll('-', ' ')

const levelOf = (step: Pick<PlannedStep, 'intensity'>): number =>
  effortOf(step)?.level ?? 3

/** "Effort 3 out of 10, easy enough to talk in full sentences", or nothing for an intensity the app does not know. */
const effortWords = (step: WorkoutStep): string => {
  const effort = effortOf(step)
  return effort === undefined
    ? ''
    : `Effort ${effort.score} out of 10, ${effort.feel}`
}

const paceOf = (step: WorkoutStep) =>
  step.pace === undefined
    ? undefined
    : formatPaceRange(step.pace.low, step.pace.high)
const powerOf = (step: WorkoutStep) =>
  step.power === undefined
    ? undefined
    : formatPowerRange(step.power.low, step.power.high)
const heartRateOf = (step: WorkoutStep) =>
  step.heartRate === undefined
    ? undefined
    : formatHeartRateRange(step.heartRate.low, step.heartRate.high)

/**
 * What a step asks for, in the Athlete's own numbers: pace on a run, with
 * heart rate as the other way to judge it, power on a ride, heart rate when
 * that is all there is, and otherwise how hard it should feel.
 */
export const stepTarget = (
  sport: PlannedWorkout['sport'],
  step: WorkoutStep
): string => {
  const pace = paceOf(step)
  const power = powerOf(step)
  const heartRate = heartRateOf(step)
  if (sport === 'running' && pace !== undefined)
    return heartRate === undefined ? pace : `${pace}, or ${heartRate}`
  if (sport === 'cycling' && power !== undefined) return power
  return heartRate ?? effortWords(step)
}

/** "Steady the whole way · 140-180 W", in place of a strip that would draw one flat bar; undefined unless the Workout is one steady step. */
export const steadyLine = (
  sport: PlannedWorkout['sport'],
  steps: readonly WorkoutStep[]
): string | undefined => {
  const [only, ...rest] = steps
  if (only === undefined || rest.length > 0 || only.kind !== 'steady')
    return undefined
  const target = stepTarget(sport, only)
  return target === ''
    ? 'Steady the whole way'
    : `Steady the whole way · ${target}`
}

/** Whether no step has a band, because the Athlete has no Threshold for the Sport. */
export const noThreshold = (steps: readonly WorkoutStep[]): boolean =>
  steps.every(
    (step) =>
      step.pace === undefined &&
      step.power === undefined &&
      step.heartRate === undefined
  )

/** "No running threshold yet", which is why a step has no band. */
export const noThresholdWords = (sport: PlannedWorkout['sport']): string =>
  `No ${sport} threshold yet, so each step goes by how it feels`

export interface StepRow {
  readonly key: string
  /** The left column: "15 min", "3 ×", or nothing for the recovery between repeats. */
  readonly time: string
  readonly name: string
  readonly target: string
  readonly zone: number | null
  /** The whole row as VoiceOver reads it. */
  readonly spoken: string
}

const recoveryName = (
  sport: PlannedWorkout['sport'],
  step: WorkoutStep
): string =>
  `${formatDuration(step.minutes * 60)} easy${sport === 'running' ? ' jog' : ''}`

const capitalised = (words: string) =>
  `${words.charAt(0).toUpperCase()}${words.slice(1)}`

const rowOf = (
  sport: PlannedWorkout['sport'],
  step: WorkoutStep,
  index: number
): StepRow => {
  const minutes = formatDuration(step.minutes * 60)
  const target = stepTarget(sport, step)
  const zone = step.zone
  const effort = effortName(step)
  const named = {
    'warm-up': { time: minutes, name: 'Warm-up' },
    'cool-down': { time: minutes, name: 'Cool-down' },
    steady: {
      time: minutes,
      name: effort === 'easy' ? 'Easy and steady' : `Steady ${effort}`,
    },
    work: {
      time: step.repeats > 1 ? `${step.repeats} ×` : minutes,
      name: step.repeats > 1 ? `${minutes} ${effort}` : capitalised(effort),
    },
    recovery: { time: '', name: recoveryName(sport, step) },
  }[step.kind] ?? { time: minutes, name: capitalised(step.kind) }
  const shown =
    step.kind === 'recovery' && target !== ''
      ? `${target}, between each one`
      : target
  const spokenTime = named.time.replace(' ×', ' times')
  return {
    key: `${index}-${step.kind}`,
    time: named.time,
    name: named.name,
    target: shown,
    zone,
    spoken: [
      spokenTime,
      named.name,
      shown.replace(/–/g, ' to ').replace(/\/⁠?km/, 'per kilometre'),
      zone === null ? null : `zone ${zone}`,
    ]
      .filter((part) => part !== null && part !== '')
      .join(', '),
  }
}

/** Whether the Workout is a Threshold Test, whose effort is one the Athlete holds as hard as they can. */
export const isThresholdTest = (workout: PlannedWorkout): boolean =>
  workout.template === 'threshold-test-run' ||
  workout.template === 'threshold-test-ride'

// A test's effort as one row: the run's three parts are one time trial, which no target paces.
const testRows = (
  workout: PlannedWorkout,
  steps: readonly WorkoutStep[]
): StepRow[] => {
  const effort = steps
    .filter(({ kind }) => kind === 'work')
    .reduce((sum, step) => sum + step.minutes * step.repeats, 0)
  const time = formatDuration(effort * 60)
  const name = workout.sport === 'running' ? 'Time trial' : 'Test effort'
  const target = 'As hard as you can hold, evenly'
  const work = {
    key: 'work',
    time,
    name,
    target,
    zone: null,
    spoken: `${time}, ${name}, ${target}`,
  }
  return steps.flatMap((step, index) =>
    step.kind === 'work'
      ? steps.findIndex(({ kind }) => kind === 'work') === index
        ? [work]
        : []
      : step.kind === 'recovery'
        ? []
        : [rowOf(workout.sport, step, index)]
  )
}

/** How to pace a Threshold Test, a line each, or undefined for any other Workout. */
export const testPacing = (
  workout: PlannedWorkout
): readonly string[] | undefined => {
  if (workout.template === 'threshold-test-ride')
    return [
      'Ride the 20 minutes on a road with no stops, or indoors.',
      'Start a little below what you think you can hold and build from halfway; a fast start costs more than it gains.',
      'Your threshold power is 95% of your average power over the 20 minutes.',
      'Wear a heart rate monitor: the test counts only when your heart rate shows it was hard.',
    ]
  if (workout.template === 'threshold-test-run')
    return [
      'Run the 30 minutes on a flat route or a track, as a race against the clock.',
      'Hold back in the first 10 minutes, then run the last 20 at the fastest pace you can hold to the end.',
      'Your threshold pace and heart rate are your averages over the last 20 minutes.',
      'Wear a heart rate monitor: the test counts only when your heart rate shows it was hard.',
    ]
  return undefined
}

/**
 * A run's or ride's steps as the screen lists them. A Workout from an older
 * API has no steps, so it shows its main set alone, which it does know.
 */
export const stepRows = (
  workout: PlannedWorkout,
  steps: readonly WorkoutStep[] | undefined
): StepRow[] => {
  if (steps !== undefined)
    return isThresholdTest(workout)
      ? testRows(workout, steps)
      : steps.map((step, index) => rowOf(workout.sport, step, index))
  if (workout.minutes === null) return []
  const zone = workout.zone
  const { intervals } = workout
  const time =
    intervals === null
      ? formatDuration(workout.minutes * 60)
      : `${intervals.repeats} ×`
  const name =
    intervals === null
      ? 'Steady'
      : `${formatDuration(intervals.minutes * 60)} main set`
  // The engine leaves the Zone out only when the Athlete has no Threshold for the Sport.
  const target =
    zone === null ? noThresholdWords(workout.sport) : `Zone ${zone}`
  return [
    {
      key: 'main',
      time,
      name,
      target,
      zone,
      spoken: `${time.replace(' ×', ' times')}, ${name}, ${target}`,
    },
  ]
}

/** One bar of the intensity strip: how long it lasts and how hard it is. */
export interface StripBar {
  readonly key: string
  readonly minutes: number
  /** 1 the easiest, 6 the hardest. */
  readonly level: number
  readonly work: boolean
}

/** Every step in the order the Athlete does them, a set's recoveries between its repeats. */
const doneInOrder = (steps: readonly WorkoutStep[]): WorkoutStep[] =>
  steps.flatMap((step, index) => {
    if (step.kind === 'recovery') return []
    const next = steps[index + 1]
    const between = next?.kind === 'recovery' ? next : undefined
    return Array.from({ length: step.repeats }, (_, repeat) => [
      step,
      ...(between !== undefined && repeat < step.repeats - 1 ? [between] : []),
    ]).flat()
  })

/** The intensity strip, and what it shows in words for VoiceOver; empty with no steps. */
export const intensityStrip = (
  steps: readonly WorkoutStep[]
): { readonly bars: StripBar[]; readonly spoken: string } => {
  const bars = doneInOrder(steps).map((step, index) => ({
    key: `${index}`,
    minutes: step.minutes,
    level: levelOf(step),
    // A steady Workout's one step is its main set, drawn in the Sport's colour as a set of intervals is.
    work: step.kind === 'work' || step.kind === 'steady',
  }))
  const spoken = steps
    .map((step) => {
      const minutes = formatDuration(step.minutes * 60)
      const effort = effortName(step)
      if (step.kind === 'work' && step.repeats > 1)
        return `${step.repeats} ${effort} blocks of ${minutes}`
      if (step.kind === 'recovery') return `${minutes} easy between them`
      const what = step.kind === 'steady' ? '' : ` ${step.kind}`
      return `${minutes} ${effort}${what}`
    })
    .join(', ')
  return { bars, spoken: `Intensity over time: ${spoken}` }
}

// The hardest step, which the advice without a power meter is about.
const hardest = (steps: readonly WorkoutStep[]): WorkoutStep | undefined =>
  steps.reduce<WorkoutStep | undefined>(
    (most, step) =>
      most === undefined || levelOf(step) > levelOf(most) ? step : most,
    undefined
  )

/**
 * How to ride it without a power meter, by heart rate or by feel, for a ride
 * set in watts; undefined for any other Workout.
 */
export const withoutPowerMeter = (
  workout: PlannedWorkout,
  steps: readonly WorkoutStep[] | undefined
): string | undefined => {
  if (workout.sport !== 'cycling') return undefined
  const main = hardest(steps ?? [])
  if (main === undefined || main.power === undefined) return undefined
  const what = main.kind === 'work' ? 'the efforts' : 'it'
  const heartRate = heartRateOf(main)
  const effort = effortOf(main)
  const byFeel =
    effort === undefined
      ? undefined
      : `a ${effort.score} out of 10, ${effort.feel}`
  if (heartRate === undefined)
    return byFeel === undefined ? undefined : `Ride ${what} at ${byFeel}.`
  return byFeel === undefined
    ? `Ride ${what} at ${heartRate}.`
    : `Ride ${what} at ${heartRate}, or at ${byFeel}.`
}

// What each Workout Template is for, in plain words, from the basis beside it in backend/domain/engine/templates.ts.
const PURPOSES: Readonly<Record<string, string>> = {
  'easy-run':
    'Easy running builds the aerobic base everything else stands on, and is easy enough to recover from by tomorrow.',
  'long-run': 'The long run teaches your body to keep going for hours.',
  'tempo-run':
    'One steady tempo block raises the pace you can hold comfortably, without the strain of harder intervals.',
  'threshold-run':
    'Threshold work raises the pace you can hold for about an hour. Short breaks let you hold it for longer than one block would.',
  'vo2max-run':
    'Short, hard repeats raise the most oxygen your body can use, which lifts every pace below it.',
  'race-pace-run':
    'Running at the pace you plan to race makes it familiar, so on the day it feels controlled.',
  'endurance-ride':
    'Easy riding builds the aerobic base for both sports, with little strain on your legs.',
  'long-ride': 'The long ride builds the endurance for hours in the saddle.',
  'sweet-spot-ride':
    'Sweet spot is steady work just under your threshold, which you can repeat and recover from.',
  'threshold-ride':
    'Threshold efforts raise the power you can hold for about an hour.',
  'vo2max-ride':
    'Short, hard efforts raise the most oxygen your body can use, which lifts the power you can hold for longer.',
  'threshold-test-run':
    'A 30-minute time trial shows where your threshold pace is now, so every workout after it is set from where you are.',
  'threshold-test-ride':
    'Twenty minutes as hard as you can hold shows where your threshold power is now, so every workout after it is set from where you are.',
  'strength-endurance':
    'Heavy strength work makes running and cycling more economical, so the same pace costs you less.',
  'strength-power':
    'Heavy lifts make running more economical, and a few jumps teach your legs to push off fast.',
  'strength-maintenance':
    'Fewer sets keep the strength you built without tiring your legs before your goal event.',
  'bodyweight-strength':
    'Working one leg at a time lets your body weight alone load each leg enough to make you more economical, with push-ups and planks for your upper body and trunk.',
  'bodyweight-power':
    'Harder variations and a jump add power to the strength you have built.',
  'bodyweight-maintenance':
    'Fewer sets keep the strength you built without tiring your legs for the rest of your training.',
  'full-body-endurance':
    'Heavy squats and deadlifts keep running and cycling economical, and a push, a pull and a press train the rest of you.',
  'full-body-maintenance':
    'Fewer sets keep the strength you built across your whole body without tiring your legs before your goal event.',
  'bodyweight-full-body':
    'One leg at a time loads your legs with body weight alone, and push-ups, rows and pike push-ups train your upper body.',
  'bodyweight-full-body-power':
    'Harder variations and a jump add power, with your upper body trained alongside.',
  'bodyweight-full-body-maintenance':
    'Fewer sets keep the strength you built across your whole body without tiring your legs for the rest of your training.',
}

const KIND_PURPOSES: Readonly<Record<string, string>> = {
  easy: 'Easy training builds your aerobic base and is easy to recover from.',
  long: 'The long workout builds endurance for your goal event.',
  hard: 'A harder workout that lifts the pace or power you can hold.',
  strength: 'Strength work makes running and cycling more economical.',
}

// What the kind of Week means for this Workout, from the engine's Week kinds.
const WEEK_REASONS: Readonly<Record<string, string>> = {
  recovery:
    'It is a lighter week, so your body absorbs the work of the weeks before.',
  peak: 'It is the hardest stretch of your season, before training eases off for your goal event.',
  taper:
    'Training eases off this week, so you arrive at your goal event fresh.',
  event:
    'Your goal event is this week, so the rest of the week stays short and easy.',
  'after-event':
    'It follows your goal event, so the week stays easy while you recover.',
  'b-event':
    'A smaller goal event falls this week, so training eases off around it.',
}

/** One part of Why this workout: the question it answers, such as "Why Wednesday", and the answer. */
export interface WhyPart {
  /** Which question it answers; undefined for a plan drafted before the Training Engine recorded its reasons. */
  readonly about: 'trains' | 'day' | 'effort' | undefined
  readonly question: string | undefined
  readonly answer: string
}

/**
 * Why this Workout, in plain words: what it trains, why on its day and why
 * this hard and this long, from the reasons the Training Engine recorded, led
 * by what its Workout Template is for. A Workout with no reasons, from an
 * engine before them or a Version whose reasons have not arrived, says what
 * its template is for and where it sits in its Phase.
 */
export const whyThisWorkout = (
  workout: PlannedWorkout,
  week: SeasonWeek,
  /** Its Version's reasons; null until they arrive. */
  held: readonly PlannedReason[] | null,
  facts: WorkoutReasonFacts
): readonly WhyPart[] => {
  const purpose =
    (workout.template === null ? undefined : PURPOSES[workout.template]) ??
    KIND_PURPOSES[workout.kind]
  const lines = workoutReasonLines(
    reasonsOfWorkout(workout, held ?? []),
    facts,
    workout.sport
  )
  const parts = [
    {
      about: 'trains' as const,
      question: 'What it trains',
      lines: [...(purpose === undefined ? [] : [purpose]), ...lines.trains],
    },
    {
      about: 'day' as const,
      question: `Why ${formatWeekday(dateOf(workout.date))}`,
      lines: lines.day,
    },
    {
      about: 'effort' as const,
      question: 'Why this hard and this long',
      lines: lines.effort,
    },
  ]
  const recorded = lines.trains.length + lines.day.length + lines.effort.length
  if (recorded === 0) {
    const place = `This is week ${week.number} of ${week.of} of your ${week.phase.toLowerCase()} phase.`
    const because = WEEK_REASONS[week.kind]
    return [
      ...(purpose === undefined ? [] : [purpose]),
      because === undefined ? place : `${place} ${because}`,
    ].map((answer) => ({ about: undefined, question: undefined, answer }))
  }
  return parts.flatMap(({ about, question, lines: said }) =>
    said.length === 0 ? [] : [{ about, question, answer: said.join(' ') }]
  )
}

/** A fact behind a Workout, led by its number where it has one, such as "2 days" and the words after it. */
export interface WhyFact {
  readonly number: string | undefined
  readonly words: string
}

/** One day of the Workout's Week, as a bar by its planned minutes. */
export interface WhyDay {
  readonly date: string
  /** "M". */
  readonly letter: string
  /** The day's height against the Week's longest day, 0 for a day with nothing planned. */
  readonly share: number
  /** Whether the Workout is on this day. */
  readonly marked: boolean
}

/** Why a Workout is planned, laid out: what it trains, where its Week sits, the Week's days, and the facts. */
export interface WhyLayout {
  /** What its Workout Template is for, under the heading. */
  readonly trains: string | undefined
  readonly phase:
    | { readonly name: string; readonly week: number; readonly weeks: number }
    | undefined
  /** "Rotterdam Marathon · 11 April 2027 · A race", the Goal Event the Phase builds towards. */
  readonly goal: string | undefined
  readonly week: {
    readonly days: readonly WhyDay[]
    /** "85% of your usual", from the Week's share of the Athlete's usual training. */
    readonly usual: string | undefined
    /** The Week's days and their minutes, as VoiceOver reads the bars. */
    readonly spoken: string
  }
  readonly facts: readonly WhyFact[]
  /** The paragraphs of a plan drafted before the Training Engine recorded its reasons; empty once it did. */
  readonly before: readonly WhyPart[]
}

/** What a Workout's Why needs to know beyond its reasons: the Goal Events with their Priority. */
export type WhyFacts = Omit<WorkoutReasonFacts, 'goalEvents'> & {
  readonly goalEvents: readonly {
    readonly id: string
    readonly name: string
    readonly date: string
    readonly priority?: string
  }[]
}

// Shown in the Phase bar, the Goal Event line and the Week's strip rather than as a fact.
const LAID_OUT = new Set(['purpose', 'week-load'])

/**
 * Why a Workout is planned, as the Workout screen lays it out: what it
 * trains, its Phase as a bar of Weeks, the Goal Event it builds towards,
 * its Week's days by planned minutes with this one marked, and the rest of
 * its reasons as facts that lead with their number where they turn on one.
 * Each part is left out when no reason says it; a plan from before the
 * reasons keeps its paragraphs.
 */
export const whyLaidOut = (
  workout: PlannedWorkout,
  week: SeasonWeek,
  held: readonly PlannedReason[] | null,
  facts: WhyFacts
): WhyLayout => {
  const reasons = reasonsOfWorkout(workout, held ?? [])
  const said = workoutReasons(reasons, facts, workout.sport)
  const purpose = reasons.find(({ code }) => code === 'purpose')?.params
  const load = reasons.find(({ code }) => code === 'week-load')?.params
  const event =
    purpose?.goalEvent === undefined
      ? undefined
      : facts.goalEvents.find(({ id }) => id === purpose.goalEvent)
  const days = Array.from({ length: 7 }, (_, at) => {
    const date = addDays(week.startsOn, at)
    const minutes = week.workouts
      .filter((each) => each.date === date)
      .reduce((sum, each) => sum + (each.minutes ?? 0), 0)
    return { date, minutes }
  })
  const longest = Math.max(...days.map(({ minutes }) => minutes), 1)
  const kind = purpose === undefined ? undefined : weekKindWords(purpose)
  return {
    trains:
      (workout.template === null ? undefined : PURPOSES[workout.template]) ??
      KIND_PURPOSES[workout.kind],
    phase:
      purpose === undefined
        ? undefined
        : {
            name: `${PHASE_NAMES[String(purpose.phase)] ?? String(purpose.phase)} Phase`,
            week: Number(purpose.week ?? 0),
            weeks: Number(purpose.weeks ?? 0),
          },
    goal:
      event === undefined
        ? undefined
        : [
            event.name,
            formatDayOfYear(dateOf(event.date), dateOf(facts.today)),
            event.priority === undefined ? undefined : `${event.priority} race`,
          ]
            .filter((part) => part !== undefined)
            .join(' · '),
    week: {
      days: days.map(({ date, minutes }) => ({
        date,
        letter: formatWeekday(dateOf(date)).charAt(0),
        share: minutes / longest,
        marked: date === workout.date,
      })),
      usual:
        load?.share === undefined
          ? undefined
          : `${Math.round(Number(load.share) * 100)}% of your usual`,
      spoken: `This week: ${days
        .map(
          ({ date, minutes }) =>
            `${formatWeekday(dateOf(date))} ${minutes === 0 ? 'rest' : formatDuration(minutes * 60)}${date === workout.date ? ', this workout' : ''}`
        )
        .join('; ')}.`,
    },
    facts: [
      ...said.flatMap(({ code, line, lead }) =>
        LAID_OUT.has(code) ? [] : [lead ?? { number: undefined, words: line }]
      ),
      ...(kind === undefined ? [] : [{ number: undefined, words: kind }]),
    ],
    before: said.length === 0 ? whyThisWorkout(workout, week, held, facts) : [],
  }
}

/**
 * Why a Workout is planned in a line, as Home says it: what it trains, or
 * all of it for a plan from before the reasons, which is short and holds
 * where it sits in its Phase.
 */
export const whyInBrief = (parts: readonly WhyPart[]): string | undefined => {
  const recorded = parts.some(({ about }) => about !== undefined)
  const said = recorded
    ? parts.filter(({ about }) => about === 'trains')
    : parts
  return said.length === 0
    ? undefined
    : said.map(({ answer }) => answer).join(' ')
}

/** "Run · Wednesday 14 January", above the title. */
export const workoutEyebrow = (
  workout: PlannedWorkout,
  today: string
): string =>
  `${sportLabel[workout.sport]} · ${formatLongDay(dateOf(workout.date), dateOf(today))}`

/** "55 min · load 78", or "45 min · 5 exercises · load 30" for strength. */
export const workoutSummary = (workout: WeekWorkout): string =>
  [
    workout.minutes === null ? null : formatDuration(workout.minutes * 60),
    workout.exercises.length === 0
      ? null
      : `${workout.exercises.length} exercises`,
    workout.trainingLoad === null
      ? null
      : `load ${Math.round(workout.trainingLoad)}`,
  ]
    .filter((part) => part !== null)
    .join(' · ')

export interface WatchLine {
  readonly text: string
  /** Positive once it is on the watch, caution when it did not get there, muted otherwise. */
  readonly tone: 'positive' | 'caution' | 'muted'
}

/**
 * Whether the Workout is on the watch, or a strength one in Hevy, as the watch screen says it: nothing
 * once it is done or past, and when it goes for one beyond the coming week.
 */
export const watchLine = (
  workout: Pick<PlannedWorkout, 'id' | 'sport' | 'date'>,
  delivery: DeliveryRow | undefined,
  { today, done, connected }: WatchContext,
  /** The day a change by hand not yet sent took it from, which the watch keeps until it is. */
  movedFrom?: string
): WatchLine | undefined => {
  if (workout.date < today) return undefined
  if (workout.id !== undefined && done.has(workout.id)) return undefined
  const where = watchStatusOf(workout, delivery, { done, connected })
  if (where === undefined) return undefined
  // A strength Workout's Delivery is to Hevy, which the server sends only while it is connected.
  if (workout.sport === 'strength' && delivery !== undefined)
    return delivery.status === 'sent'
      ? { text: 'In Hevy', tone: 'positive' }
      : delivery.status === 'failed'
        ? {
            text: `Not in Hevy: ${notInHevyReason(delivery.failure)}`,
            tone: 'caution',
          }
        : { text: 'Waiting to go to Hevy', tone: 'muted' }
  // Mobility is never sent anywhere; strength waits only for Hevy.
  if (where.status === 'app-only')
    return {
      text:
        workout.sport === 'mobility'
          ? 'Stays in the app'
          : 'Stays in the app for now',
      tone: 'muted',
    }
  if (workout.date > lastWatchDay(today))
    return { text: 'Goes to your watch in the week before it', tone: 'muted' }
  if (where.status === 'on-watch')
    return movedFrom === undefined
      ? { text: 'On your watch', tone: 'positive' }
      : {
          text: `Still on ${formatWeekday(dateOf(movedFrom))} on your watch until this change reaches TrainWise`,
          tone: 'muted',
        }
  if (where.status === 'not-sent')
    return {
      text: `Not on your watch: ${notSentReason(where.failure)}`,
      tone: 'caution',
    }
  return { text: 'On its way to your watch', tone: 'muted' }
}
