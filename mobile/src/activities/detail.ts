import { effectOf } from '@/condition/condition'
import {
  formatChange,
  formatCount,
  formatDistance,
  formatDuration,
  formatHeartRate,
  formatLongDay,
  formatPace,
  formatPower,
  formatTime,
} from '@/format/format'
import { type Sport, sportLabel } from '@/ui/sport'

export interface ActivityFacts {
  readonly sport: Sport
  readonly startedAt: Date
  readonly durationSeconds: number
  readonly distanceMeters: number | null
  readonly trainingLoad: number | null
  readonly averageHeartRate: number | null
  readonly averagePower: number | null
  readonly elevationGainMeters?: number | null
  readonly best20MinutePower?: number | null
  readonly provider?: string | null
  readonly deviceName?: string | null
}

/** The line above an Activity's name, such as "Run · Wednesday 14 January · 18:05", with the year when it is not this year's. */
export const activityEyebrow = (activity: ActivityFacts, today: Date): string =>
  [
    sportLabel[activity.sport],
    formatLongDay(activity.startedAt, today),
    formatTime(activity.startedAt),
  ].join(' · ')

export interface Fact {
  readonly label: string
  readonly value: string
}

const moved = (
  activity: ActivityFacts
): activity is ActivityFacts & {
  readonly distanceMeters: number
} => activity.distanceMeters !== null && activity.distanceMeters > 0

/** What the device measured, each only when it did: a strength session has no distance. */
export const activityFacts = (activity: ActivityFacts): readonly Fact[] => [
  { label: 'Time', value: formatDuration(activity.durationSeconds) },
  ...(moved(activity)
    ? [{ label: 'Distance', value: formatDistance(activity.distanceMeters) }]
    : []),
  ...(moved(activity) && activity.sport === 'running'
    ? [
        {
          label: 'Pace',
          value: formatPace(
            activity.durationSeconds / (activity.distanceMeters / 1000)
          ),
        },
      ]
    : []),
  ...(activity.averageHeartRate === null
    ? []
    : [
        {
          label: 'Average heart rate',
          value: formatHeartRate(activity.averageHeartRate),
        },
      ]),
  ...(activity.averagePower === null
    ? []
    : [{ label: 'Average power', value: formatPower(activity.averagePower) }]),
  ...(activity.best20MinutePower === null ||
  activity.best20MinutePower === undefined
    ? []
    : [
        {
          label: 'Best 20 min power',
          value: formatPower(activity.best20MinutePower),
        },
      ]),
  // A flat route's nothing is left out, as an indoor session's is.
  ...(activity.elevationGainMeters === null ||
  activity.elevationGainMeters === undefined ||
  Math.round(activity.elevationGainMeters) === 0
    ? []
    : [
        { label: 'Climb', value: formatDistance(activity.elevationGainMeters) },
      ]),
  ...(activity.trainingLoad === null
    ? []
    : [{ label: 'Load', value: formatCount(activity.trainingLoad) }]),
]

const PROVIDERS: Readonly<Record<string, string>> = {
  'intervals.icu': 'Intervals.icu',
  hevy: 'Hevy',
}

/** Where an Activity came from, such as "From Garmin Forerunner 965 via Intervals.icu", or undefined for one no Provider sent. */
export const activitySource = (activity: ActivityFacts): string | undefined => {
  if (activity.provider === null || activity.provider === undefined)
    return undefined
  const provider = PROVIDERS[activity.provider] ?? activity.provider
  return activity.deviceName === null || activity.deviceName === undefined
    ? `From ${provider}`
    : `From ${activity.deviceName} via ${provider}`
}

// A tenth while small, so an easy session's 0.6 does not read as nothing.
const amount = (n: number) => Number(n.toFixed(Math.abs(n) < 10 ? 1 : 0))

const shownAdded = (n: number) =>
  amount(n) === 0
    ? 'almost unchanged'
    : formatChange(amount(n), Math.abs(n) < 10 ? 1 : 0)

const spokenAdded = (n: number) =>
  amount(n) === 0 ? 'almost nothing' : String(amount(n))

/** What the Activity did to Fitness and Fatigue on its day, as shown and as VoiceOver reads it. */
export const activityEffect = (
  activity: ActivityFacts
): { readonly shown: string; readonly spoken: string } | undefined => {
  if (activity.trainingLoad === null || activity.trainingLoad === 0)
    return undefined
  const { fitness, fatigue } = effectOf(activity.trainingLoad)
  return {
    shown: `Fitness ${shownAdded(fitness)} · Fatigue ${shownAdded(fatigue)}`,
    spoken: `It added ${spokenAdded(fitness)} to your Fitness and ${spokenAdded(fatigue)} to your Fatigue.`,
  }
}
