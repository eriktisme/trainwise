import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { Icon } from './icon'
import { Text } from './text'

interface Check<T extends string> {
  readonly value: T
  readonly title: string
  /** Drawn before the title, such as a Sport's colour, which the title always names too. */
  readonly leading?: ReactNode
  readonly testID?: string
}

interface CheckListProps<T extends string> {
  /** What the choices are, read before them. */
  readonly label: string
  readonly choices: readonly Check<T>[]
  readonly values: readonly T[]
  readonly onToggle: (value: T) => void
}

/**
 * Turns each of a few choices on or off, such as the Sports to train. A
 * ticked one has a filled box with a tick and bold words, not only the
 * accent colour, and every border keeps one width so nothing shifts.
 */
export function CheckList<T extends string>({
  label,
  choices,
  values,
  onToggle,
}: CheckListProps<T>) {
  return (
    <View accessibilityLabel={label} className="gap-2">
      <Text variant="label">{label}</Text>
      {choices.map((choice) => {
        const checked = values.includes(choice.value)
        return (
          <Pressable
            key={choice.value}
            testID={choice.testID}
            accessibilityRole="checkbox"
            accessibilityLabel={choice.title}
            accessibilityState={{ checked }}
            onPress={() => onToggle(choice.value)}
            className={`min-h-11 flex-row items-center gap-3 rounded-lg border-2 px-3.5 py-3 active:opacity-70 ${checked ? 'border-accent bg-accent-soft' : 'border-border'}`}
          >
            <View
              className={`size-5 items-center justify-center rounded-sm border-2 ${checked ? 'border-accent bg-accent' : 'border-muted'}`}
            >
              {checked ? (
                <Icon
                  name="check"
                  className="size-3.5"
                  colorClassName="accent-accent-foreground"
                />
              ) : null}
            </View>
            {choice.leading}
            <Text
              className={`flex-1 ${checked ? 'font-semibold' : 'font-medium'}`}
            >
              {choice.title}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
