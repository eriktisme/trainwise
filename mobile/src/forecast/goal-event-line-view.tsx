import { router } from 'expo-router'
import { Pressable, Text as NativeText, View } from 'react-native'

import { Icon } from '@/ui/icon'
import { Text } from '@/ui/text'

import type { GoalEventLine, GoalEventTone } from './goal-event-line'

// State, never emphasis: held stays muted, and the arrow's shape says it without colour.
const MARKS = {
  improved: { icon: 'arrow-up', color: 'accent-positive' },
  held: { icon: 'level', color: 'accent-muted' },
  slipped: { icon: 'arrow-down', color: 'accent-caution' },
} as const satisfies Record<GoalEventTone, unknown>

/**
 * The line under a Workout's reason: the Goal Event it is for and how the
 * current Phase moved that Goal Event's range today. A slipped range points
 * at its Forecast, and the whole line is the link, so it is easy to tap.
 */
export function GoalEventLineView({
  line,
  variant,
  from,
}: {
  readonly line: GoalEventLine
  /** The reason's own size above it: a caption on Home, body on the Workout screen. */
  readonly variant: 'caption' | 'body'
  /** The screen it sits on, named in the Forecast's link back. */
  readonly from: string
}) {
  const mark = MARKS[line.tone]
  const slipped = line.tone === 'slipped'
  const words = (
    <>
      <Icon
        name={mark.icon}
        size={16}
        line={variant}
        colorClassName={mark.color}
      />
      <Text variant={variant} tone="muted" className="flex-1">
        <NativeText className="font-semibold text-foreground">
          {line.lead}
        </NativeText>
        {` ${line.change}`}
        {slipped ? (
          <NativeText className="font-semibold text-accent">
            {' '}
            See why
          </NativeText>
        ) : null}
      </Text>
    </>
  )
  if (!slipped)
    return (
      <View
        testID="goal-event-line"
        accessible
        accessibilityLabel={line.spoken}
        className="flex-row items-start gap-2"
      >
        {words}
      </View>
    )
  return (
    <Pressable
      testID="goal-event-line"
      accessibilityRole="link"
      accessibilityLabel={`${line.spoken} See why.`}
      accessibilityHint="Opens its forecast"
      onPress={() =>
        router.push({
          pathname: '/forecast',
          params: { id: line.goalEventId, from },
        })
      }
      className="min-h-11 flex-row items-start gap-2 active:opacity-70"
    >
      {words}
    </Pressable>
  )
}
