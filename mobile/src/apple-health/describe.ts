import type { PhoneMeasure } from '@repo/contracts'

import {
  formatDuration,
  formatHeartRate,
  formatRecentDay,
  keepTogether,
} from '@/format/format'
import { dateOf } from '@/plan/days'

import type { Received } from './apple-health'

/** The three kinds TrainWise asks Apple Health for, each with why it wants it. */
export const HEALTH_MEASURES: readonly {
  readonly measure: PhoneMeasure
  readonly name: string
  readonly why: string
}[] = [
  {
    measure: 'sleep duration',
    name: 'Sleep',
    why: 'How long you slept, the biggest part of recovering',
  },
  {
    measure: 'resting heart rate',
    name: 'Resting heart rate',
    why: 'Higher than usual can mean you have not recovered yet',
  },
  {
    measure: 'hrv sdnn',
    name: 'Heart-rate variability',
    why: 'Lower than usual can mean your body is under strain',
  },
]

// Where iOS keeps an app's access to Apple Health, since only the Athlete can change it.
const WHERE_TO_ALLOW =
  'In the Health app, tap your picture, then Apps, then TrainWise, and turn on what you want to share.'

const valueOf = (measure: PhoneMeasure, value: number): string =>
  measure === 'sleep duration'
    ? formatDuration(value)
    : measure === 'resting heart rate'
      ? formatHeartRate(value)
      : `${Math.round(value)} ms`

/** "Last night · 7 h 12", "Yesterday · 48 bpm", or "Nothing yet". */
export const receivedLine = (
  measure: PhoneMeasure,
  received: Received | undefined,
  today: string
): string => {
  if (received === undefined) return 'Nothing yet'
  const day = formatRecentDay(dateOf(received.day), dateOf(today))
  const when =
    measure === 'sleep duration' && day === 'Today' ? 'Last night' : day
  return keepTogether(`${when} · ${valueOf(measure, received.value)}`)
}

/**
 * What to say when a kind has sent nothing. iOS never tells an app what the
 * Athlete refused, so it says what has arrived and where to allow the rest,
 * rather than guessing.
 */
export const missingNote = (
  received: Partial<Record<PhoneMeasure, Received>>,
  sending: boolean
): string | undefined => {
  const missing = HEALTH_MEASURES.filter(
    ({ measure }) => received[measure] === undefined
  )
  if (missing.length === 0) return undefined
  if (sending)
    return 'Sending what Apple Health holds. It shows here once TrainWise has it, which needs signal.'
  if (missing.length === HEALTH_MEASURES.length)
    return `Nothing has arrived from Apple Health yet. It needs a watch or app that records your nights, and TrainWise allowed to read them. ${WHERE_TO_ALLOW}`
  const names = missing.map(({ name }) => name.toLowerCase()).join(' or ')
  return `Nothing yet for ${names}. Your watch may not record it, or TrainWise may not be allowed to read it. ${WHERE_TO_ALLOW}`
}
