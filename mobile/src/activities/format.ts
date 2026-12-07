import type { Sport } from '@repo/contracts'

// Running and cycling read as Run and Ride on screen.
const SPORT: Record<Sport, string> = {
  running: 'Run',
  cycling: 'Ride',
  strength: 'Strength',
  mobility: 'Mobility',
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

/** "1 h 25" or "45 min". */
export const formatDuration = (seconds: number): string => {
  const minutes = Math.round(seconds / 60)
  const hours = Math.floor(minutes / 60)
  if (hours === 0) return `${minutes} min`
  return `${hours} h ${String(minutes % 60).padStart(2, '0')}`
}

/** "12.4 km", or "850 m" under a kilometre. */
export const formatDistance = (meters: number): string =>
  meters < 1000
    ? `${Math.round(meters)} m`
    : `${(Math.round(meters / 100) / 10).toFixed(1)} km`

/** The line under an Activity's name, such as "Run · Sat 6 Dec · 1 h 25 · 12.4 km". */
export const describeActivity = (activity: {
  readonly sport: Sport
  readonly startedAt: Date
  readonly durationSeconds: number
  readonly distanceMeters: number | null
}): string =>
  [
    SPORT[activity.sport],
    `${DAYS[activity.startedAt.getDay()]} ${activity.startedAt.getDate()} ${MONTHS[activity.startedAt.getMonth()]}`,
    formatDuration(activity.durationSeconds),
    ...(activity.distanceMeters === null || activity.distanceMeters === 0
      ? []
      : [formatDistance(activity.distanceMeters)]),
  ].join(' · ')
