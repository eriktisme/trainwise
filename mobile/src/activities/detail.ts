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
}

/** The line above an Activity's name, such as "Run · Wednesday 14 January · 18:05". */
export const activityEyebrow = (activity: ActivityFacts): string =>
  [
    sportLabel[activity.sport],
    formatLongDay(activity.startedAt),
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
  ...(activity.trainingLoad === null
    ? []
    : [{ label: 'Load', value: formatCount(activity.trainingLoad) }]),
]

// A tenth while small, so an easy session's +0.6 does not read as nothing.
const change = (n: number) => formatChange(n, Math.abs(n) < 10 ? 1 : 0)

/** What the Activity did to Fitness and Fatigue on its day, as shown and as VoiceOver reads it. */
export const activityEffect = (
  activity: ActivityFacts
): { readonly shown: string; readonly spoken: string } | undefined => {
  if (activity.trainingLoad === null || activity.trainingLoad === 0)
    return undefined
  const { fitness, fatigue } = effectOf(activity.trainingLoad)
  return {
    shown: `Fitness ${change(fitness)} · Fatigue ${change(fatigue)}`,
    spoken: `It added ${change(fitness).slice(1)} to your Fitness and ${change(fatigue).slice(1)} to your Fatigue.`,
  }
}
