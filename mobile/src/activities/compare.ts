import type { ActivityMatch } from '@repo/contracts'

import {
  formatCount,
  formatDuration,
  formatHeartRate,
  formatPace,
  formatPaceRange,
  formatPower,
  formatPowerRange,
} from '@/format/format'
import type { Sport } from '@/ui/sport'

/** How an Activity compares with the Workout it carried out, as TrainWise sent it. */
export type Comparison = Extract<
  ActivityMatch,
  { readonly comparison: unknown }
>['comparison']
type Step = NonNullable<Comparison['steps']>[number]
type Band = NonNullable<Step['pace']>
type Planned = NonNullable<Comparison['time']>
type Verdict = Band['verdict']

type Measure = 'pace' | 'power' | 'heartRate' | 'time'

// Each Sport is judged by what its watch shows during the step.
const MEASURES: Readonly<Record<Sport, readonly Measure[]>> = {
  running: ['pace', 'heartRate', 'time'],
  cycling: ['power', 'heartRate', 'time'],
  strength: ['time'],
  mobility: ['time'],
}

const MEASURE_NAMES: Readonly<Record<Measure, string>> = {
  pace: 'on pace',
  power: 'on power',
  heartRate: 'in the heart rate band',
  time: 'on time',
}

// Pace under plan is slower, since Verdict reads under as less.
const OFF_WORDS: Readonly<Record<Measure, Record<'under' | 'over', string>>> = {
  pace: { under: 'slower', over: 'faster' },
  power: { under: 'lower', over: 'higher' },
  heartRate: { under: 'lower', over: 'higher' },
  time: { under: 'shorter', over: 'longer' },
}

const STEP_NAMES: Readonly<Record<Step['kind'], string>> = {
  'warm-up': 'Warm-up',
  work: 'Block',
  recovery: 'Recovery',
  'cool-down': 'Cool-down',
  steady: 'Steady',
}

const measureOf = (step: Step, sport: Sport): Measure | undefined =>
  MEASURES[sport].find((measure) => step[measure] !== null)

const bandText = (measure: Exclude<Measure, 'time'>, band: Band): string => {
  const low = Math.min(band.low, band.high)
  const high = Math.max(band.low, band.high)
  if (measure === 'pace') return formatPaceRange(low, high)
  if (measure === 'power') return formatPowerRange(low, high)
  return `${Math.round(low)}–${formatHeartRate(high)}`
}

const doneText = (measure: Measure, step: Step): string => {
  if (measure === 'time') return formatDuration(step.time?.done ?? 0)
  const done = step[measure]?.done ?? 0
  if (measure === 'pace') return formatPace(done)
  if (measure === 'power') return formatPower(done)
  return formatHeartRate(done)
}

/** One planned step next to what was done in it, by the measure its Sport is followed by. */
export interface StepRow {
  readonly name: string
  readonly done: string
  readonly verdict: Verdict
  /** Empty for a step that was not done, where nothing was planned to show. */
  readonly planned: string
  /** The verdict in words, so it is never told by colour alone: "on target", "slower"; empty for a step not done. */
  readonly words: string
}

/** The step-by-step table: each step's name, what was planned, what was done, and how it compares. */
export const stepRows = (
  steps: readonly Step[],
  sport: Sport
): readonly StepRow[] => {
  let block = 0
  return steps.flatMap((step): StepRow[] => {
    if (step.kind === 'work') block += 1
    const name = step.kind === 'work' ? `Block ${block}` : STEP_NAMES[step.kind]
    const measure = measureOf(step, sport)
    // The server sends no planned amounts for a step nothing was done in.
    if (measure === undefined)
      return [
        { name, planned: '', done: 'Not done', verdict: 'under', words: '' },
      ]
    const verdict =
      measure === 'time'
        ? (step.time?.verdict ?? 'on-target')
        : (step[measure]?.verdict ?? 'on-target')
    const band = measure === 'time' ? null : step[measure]
    return [
      {
        name,
        planned:
          band === null
            ? formatDuration(step.time?.planned ?? 0)
            : bandText(measure as Exclude<Measure, 'time'>, band),
        done: doneText(measure, step),
        verdict,
        words:
          verdict === 'on-target' ? 'on target' : OFF_WORDS[measure][verdict],
      },
    ]
  })
}

// The server's verdict on load, on target within a tenth either way.
const COMPLETED: Readonly<Record<Verdict, string>> = {
  'on-target': 'Done as planned',
  over: 'Done, harder than planned',
  under: 'Done, lighter than planned',
}

/** "Done as planned · 3 of 3 blocks on pace", or "Partly done", the line under the title. */
export const comparisonHeadline = (
  comparison: Comparison,
  sport: Sport
): string => {
  const done =
    comparison.completion === 'completed'
      ? COMPLETED[comparison.trainingLoad?.verdict ?? 'on-target']
      : 'Partly done'
  const work = (comparison.steps ?? []).filter((step) => step.kind === 'work')
  const measure = work
    .map((step) => measureOf(step, sport))
    .find((each) => each !== undefined)
  if (measure === undefined) return done
  const onTarget = work.filter(
    (step) =>
      (measure === 'time' ? step.time : step[measure])?.verdict === 'on-target'
  ).length
  const blocks = work.length === 1 ? 'block' : 'blocks'
  return `${done} · ${onTarget} of ${work.length} ${blocks} ${MEASURE_NAMES[measure]}`
}

/** "planned 55 min", the line under a measure the Workout planned. */
export const plannedLine = (
  amount: Planned | null,
  what: 'time' | 'load'
): string | undefined =>
  amount === null
    ? undefined
    : `planned ${what === 'time' ? formatDuration(amount.planned) : formatCount(amount.planned)}`
