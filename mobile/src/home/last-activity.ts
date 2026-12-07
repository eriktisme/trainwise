import { mondayOf } from '@/analytics/hours'
import { startOfDay } from '@/condition/condition'
import {
  formatCount,
  formatDistance,
  formatDuration,
  formatHeartRate,
  formatPower,
} from '@/format/format'
import type { Sport } from '@/ui/sport'

import type { ActivityFacts } from '@/activities/detail'

const NOUNS: Record<Sport, string> = {
  running: 'run',
  cycling: 'ride',
  strength: 'session',
  mobility: 'session',
}

/** The button that opens the last Activity, such as "See the ride". */
export const seeLabel = (sport: Sport): string => `See the ${NOUNS[sport]}`

/** The three numbers on the last Activity's card. */
export const lastActivityStats = (
  activity: ActivityFacts
): readonly { readonly label: string; readonly value: string }[] => [
  ...(activity.distanceMeters === null || activity.distanceMeters === 0
    ? []
    : [{ label: 'Distance', value: formatDistance(activity.distanceMeters) }]),
  { label: 'Time', value: formatDuration(activity.durationSeconds) },
  ...(activity.trainingLoad === null
    ? []
    : [{ label: 'Load', value: formatCount(activity.trainingLoad) }]),
]

const sameDay = (a: Date, b: Date) =>
  startOfDay(a).getTime() === startOfDay(b).getTime()

/**
 * The note under the last Activity's numbers, such as "Training load 142,
 * the hardest day this week. Average power 168 W, average heart rate 152 bpm."
 */
export const lastActivityNote = (
  activity: ActivityFacts,
  all: readonly Pick<ActivityFacts, 'startedAt' | 'trainingLoad'>[],
  today: Date
): string | undefined => {
  const sentences: string[] = []
  if (activity.trainingLoad !== null) {
    const monday = mondayOf(today)
    const week = all.filter(({ startedAt }) => startedAt >= monday)
    const loadOn = (day: Date) =>
      week
        .filter(({ startedAt }) => sameDay(startedAt, day))
        .reduce((sum, { trainingLoad }) => sum + (trainingLoad ?? 0), 0)
    const days = new Set(
      week.map(({ startedAt }) => startOfDay(startedAt).getTime())
    )
    const own = loadOn(activity.startedAt)
    const hardest =
      activity.startedAt >= monday &&
      days.size > 1 &&
      [...days].every((day) => loadOn(new Date(day)) <= own)
    sentences.push(
      `Training load ${formatCount(activity.trainingLoad)}${hardest ? ', the hardest day this week' : ''}.`
    )
  }
  const measured = [
    ...(activity.averagePower === null
      ? []
      : [`average power ${formatPower(activity.averagePower)}`]),
    ...(activity.averageHeartRate === null
      ? []
      : [`average heart rate ${formatHeartRate(activity.averageHeartRate)}`]),
  ].join(', ')
  if (measured !== '')
    sentences.push(`${measured.charAt(0).toUpperCase()}${measured.slice(1)}.`)
  return sentences.length === 0 ? undefined : sentences.join(' ')
}
