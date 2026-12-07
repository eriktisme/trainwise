import { formatDay, formatDistance, formatDuration } from '@/format/format'
import { type Sport, sportLabel } from '@/ui/sport'

/** The line under an Activity's name, such as "Run · Sun 6 Dec · 1 h 25 · 12.4 km". */
export const describeActivity = (activity: {
  readonly sport: Sport
  readonly startedAt: Date
  readonly durationSeconds: number
  readonly distanceMeters: number | null
}): string =>
  [
    sportLabel[activity.sport],
    formatDay(activity.startedAt),
    formatDuration(activity.durationSeconds),
    ...(activity.distanceMeters === null || activity.distanceMeters === 0
      ? []
      : [formatDistance(activity.distanceMeters)]),
  ].join(' · ')
