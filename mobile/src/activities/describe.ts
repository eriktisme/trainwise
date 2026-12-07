import { formatDay, formatDistance, formatDuration } from '@/format/format'
import { type Sport, sportLabel } from '@/ui/sport'

/**
 * The line under an Activity's name, such as "Run · Sun 6 Dec · 1 h 25 · 12.4 km", with the year when it is not this year's.
 * The Sport is left out when the name already is it, so "Strength" never reads "Strength · Strength".
 */
export const describeActivity = (
  activity: {
    readonly name: string
    readonly sport: Sport
    readonly startedAt: Date
    readonly durationSeconds: number
    readonly distanceMeters: number | null
  },
  today: Date
): string =>
  [
    ...(activity.name.trim().toLowerCase() ===
    sportLabel[activity.sport].toLowerCase()
      ? []
      : [sportLabel[activity.sport]]),
    formatDay(activity.startedAt, today),
    formatDuration(activity.durationSeconds),
    ...(activity.distanceMeters === null || activity.distanceMeters === 0
      ? []
      : [formatDistance(activity.distanceMeters)]),
  ].join(' · ')
