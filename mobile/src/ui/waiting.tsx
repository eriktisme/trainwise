import type { ReactNode } from 'react'
import { View } from 'react-native'
import Animated from 'react-native-reanimated'

import { Button } from './button'
import { fadeIn, useReduceMotion } from './motion'
import { Text } from './text'
import { useWaitStage } from './use-wait-stage'

interface WaitingProps {
  /** True until what the screen waits for has arrived. */
  readonly waiting: boolean
  /** What stands in the content's place, usually a `Placeholder` shaped like it. */
  readonly placeholder: ReactNode
  /** Said once the wait runs past ten seconds: why, and that it fills in by itself. */
  readonly longer: string
  /** A way to move on without it, when the screen has none of its own. */
  readonly onCarryOn?: () => void
  /** The content, which fades into place once it arrives. */
  readonly children: ReactNode
}

/**
 * A wait that never blinks or dead-ends: nothing for the first moment, then
 * `placeholder` for at least a moment, and after ten seconds `longer`, with
 * a way to carry on. The content fills in whenever it arrives.
 */
export function Waiting({
  waiting,
  placeholder,
  longer,
  onCarryOn,
  children,
}: WaitingProps) {
  const stage = useWaitStage(waiting)
  const still = useReduceMotion()
  if (stage === 'hidden')
    return waiting ? null : (
      <Animated.View style={fadeIn(still)}>{children}</Animated.View>
    )
  return (
    <View className="gap-3">
      {placeholder}
      {stage === 'taking longer' ? (
        <Animated.View testID="taking-longer" style={fadeIn(still)}>
          <View className="gap-3">
            <Text variant="caption">{longer}</Text>
            {onCarryOn === undefined ? null : (
              <Button label="Carry on" onPress={onCarryOn} variant="outline" />
            )}
          </View>
        </Animated.View>
      ) : null}
    </View>
  )
}
