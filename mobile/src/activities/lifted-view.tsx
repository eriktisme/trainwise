import type { ActivityExercise } from '@repo/contracts'
import { View } from 'react-native'

import { Text } from '@/ui/text'

import { liftedOf, spokenLifted } from './lifted'

/** A strength Activity's own: what it was lifted in, and where it came from. */
export interface LiftedActivity {
  readonly sport: string
  readonly provider: string | null
  readonly exercises: readonly ActivityExercise[] | null
}

// Only Hevy records sets; a strength session from anywhere else says so once, rather than showing nothing.
const missingLine = (provider: string | null): string | null =>
  provider === 'hevy'
    ? 'Your sets from Hevy arrive with the next update.'
    : provider === null
      ? null
      : 'Only Hevy sends the sets and weights of a strength session. Log the next one in Hevy to see them here.'

/** Each exercise of a strength Activity as done: its working sets on one line, its warm-up under it. */
export function WhatYouLifted({
  activity,
}: {
  readonly activity: LiftedActivity
}) {
  if (activity.sport !== 'strength') return null
  const exercises = activity.exercises ?? []
  if (exercises.length === 0) {
    const missing = missingLine(activity.provider)
    if (missing === null) return null
    return (
      <View testID="lifted" className="gap-1.5">
        <Text variant="heading" accessibilityRole="header">
          What you lifted
        </Text>
        <Text testID="lifted-missing" variant="caption">
          {missing}
        </Text>
      </View>
    )
  }
  const { summary, rows } = liftedOf(exercises)
  return (
    <View testID="lifted" className="gap-1">
      <Text variant="heading" accessibilityRole="header">
        What you lifted
      </Text>
      <Text variant="caption">{summary}</Text>
      <View>
        {rows.map((row) => (
          <View
            key={row.key}
            testID="lifted-exercise"
            accessible
            accessibilityLabel={spokenLifted(row)}
            className="gap-0.5 border-b border-border py-3"
          >
            <Text className="font-medium">{row.name}</Text>
            {row.sets === '' ? null : (
              <Text className="font-semibold tabular-nums">{row.sets}</Text>
            )}
            {row.warmUp === null ? null : (
              // Tabular figures would widen the hyphen in "Warm-up".
              <Text variant="caption">{row.warmUp}</Text>
            )}
          </View>
        ))}
      </View>
    </View>
  )
}
