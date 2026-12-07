import { Text as NativeText, View } from 'react-native'

import { Text } from './text'

interface NumberedStepsProps {
  /** What the steps add up to, such as how long they take. */
  readonly title: string
  readonly steps: readonly string[]
  /** The step the person is on, counted from 1, which is filled in. */
  readonly current: number
}

/** The steps of a short guided setup, on a surface, with the current one marked. */
export function NumberedSteps({ title, steps, current }: NumberedStepsProps) {
  return (
    <View className="gap-1 rounded-2xl bg-surface p-4">
      <Text className="font-semibold">{title}</Text>
      {steps.map((step, index) => {
        const isCurrent = index + 1 === current
        return (
          <View
            key={step}
            accessible
            accessibilityLabel={`Step ${index + 1}: ${step}${isCurrent ? ', current step' : ''}`}
            className="flex-row items-start gap-3 py-2"
          >
            <View
              className={`size-6 items-center justify-center rounded-full ${isCurrent ? 'bg-accent' : 'bg-background'}`}
            >
              <NativeText
                className={`font-sans text-xs font-bold ${isCurrent ? 'text-accent-foreground' : 'text-foreground'}`}
              >
                {index + 1}
              </NativeText>
            </View>
            <Text className="flex-1">{step}</Text>
          </View>
        )
      })}
    </View>
  )
}
