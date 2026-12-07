import { View } from 'react-native'

import { Text } from './text'

interface StepProgressProps {
  readonly step: number
  readonly of: number
}

/**
 * Where a person is in a short guided setup, in words and as a bar, so the
 * bar is a help rather than the message.
 */
export function StepProgress({ step, of }: StepProgressProps) {
  return (
    <View className="gap-2">
      <Text variant="caption">{`Step ${step} of ${of}`}</Text>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="flex-row gap-1"
      >
        {Array.from({ length: of }, (_, index) => (
          <View
            key={index}
            className={`h-1 flex-1 rounded-full ${index < step ? 'bg-accent' : 'bg-border'}`}
          />
        ))}
      </View>
    </View>
  )
}
