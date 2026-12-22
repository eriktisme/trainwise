import {
  type PainArea,
  type PainEasing,
  painEasings,
  type PainReport,
  type PainSeverity,
  type ReportPain,
} from '@repo/contracts'

/** Each place it may hurt, as the form offers it: where, never what it is. */
export const AREA_NAMES: Readonly<Record<PainArea, string>> = {
  'foot-ankle': 'Foot or ankle',
  'shin-calf': 'Shin or calf',
  knee: 'Knee',
  thigh: 'Thigh',
  hip: 'Hip',
  back: 'Back',
  'upper-body': 'Upper body',
  chest: 'Chest',
}

export const SEVERITY_CHOICES: readonly {
  readonly value: PainSeverity
  readonly title: string
  readonly detail: string
}[] = [
  {
    value: 'mild',
    title: 'Mild',
    detail: 'I notice it, but I can train as usual',
  },
  {
    value: 'moderate',
    title: 'Moderate',
    detail: 'It gets worse when I train, or I hold back',
  },
  {
    value: 'severe',
    title: 'Severe',
    detail: 'It stops me training, or hurts when I rest',
  },
]

export type PainReported = Pick<
  ReportPain,
  'area' | 'severity' | 'changesMovement'
>

/** What to do, in fixed words that name no condition, worked out on the phone so it shows with no signal. */
export interface PainAdvice {
  /** True when it says to stop training and see a professional. */
  readonly stop: boolean
  /** "You told TrainWise: knee, moderate, you move as usual." */
  readonly told: string
  readonly title: string
  readonly body: string
  /** Said first and plainly when the pain may need help now, such as in the chest. */
  readonly urgent: string | undefined
  readonly today: string
}

/** Said whenever pain rules training out, here and on the Race Week. */
export const REST_UNTIL_SEEN =
  'Rest until a doctor or physiotherapist has looked at it'

const OR_CALL_NOW =
  'or you feel short of breath, dizzy or faint, call your local emergency number now.'

/** Said first, plainly, for pain in the chest. */
export const CHEST_URGENT = `If it came on suddenly, ${OR_CALL_NOW}`

/** Said wherever the Coach gives no answer, since the Athlete may have asked it about pain. */
export const WITHOUT_COACH = `If you are in pain or feel unwell, stop training and use Something hurts. If your chest hurts, ${OR_CALL_NOW}`

const LATER =
  'If it still hurts in a week, or it gets worse, see a doctor or physiotherapist.'

const whyStop = (
  { area, severity, changesMovement }: PainReported,
  { lengthens }: PainEasing
): string => {
  if (area === 'chest') return 'You said it is in your chest.'
  if (severity === 'severe') return 'You said the pain is severe.'
  if (changesMovement) return 'You said it changes how you move.'
  if (lengthens !== null)
    return 'Pain you reported earlier still rules training out.'
  return 'You have reported pain for a week.'
}

const DAY_MS = 24 * 60 * 60 * 1000

const daysOf = ({ from, until }: PainEasing) =>
  Math.round((Date.parse(until) - Date.parse(from)) / DAY_MS) + 1

/**
 * What to do about `report`, with the stricter rule of any earlier Pain
 * Report on the phone still running, as the Training Engine eases the plan.
 */
export const painAdvice = (
  report: PainReport,
  earlier: readonly PainReport[]
): PainAdvice => {
  const easing = painEasings([
    ...earlier.filter(({ id }) => id !== report.id),
    report,
  ]).find(({ pain }) => pain === report.id) as PainEasing
  const { restriction } = easing
  const days = daysOf(easing)
  const told = `You told TrainWise: ${AREA_NAMES[report.area].toLowerCase()}, ${report.severity}, ${report.changesMovement ? 'it changes how you move' : 'you move as usual'}.`
  if (restriction === 'no-training')
    return {
      stop: true,
      told,
      title: 'Stop training, and see a professional',
      body: `${whyStop(report, easing)} ${REST_UNTIL_SEEN}, even if your plan still shows a workout.`,
      urgent: report.area === 'chest' ? CHEST_URGENT : undefined,
      today: 'No training today.',
    }
  if (restriction === 'no-running')
    return {
      stop: false,
      told,
      title: `Rest from running for ${days} days`,
      body: `Easy cycling is fine, as long as it does not hurt. ${LATER}`,
      urgent: undefined,
      today: 'No running today.',
    }
  return {
    stop: false,
    told,
    title: `Keep it easy for ${days} days`,
    body: `Only easy sessions, and stop if it hurts more. ${LATER}`,
    urgent: undefined,
    today: 'Only easy training today, or rest.',
  }
}
