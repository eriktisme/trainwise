import { Pressable, useWindowDimensions, View } from 'react-native'

import { Icon } from './icon'
import { markSize } from './layout'
import { Text } from './text'

interface Check<T extends string> {
  readonly value: T
  readonly title: string
  /** A fill class, such as a Sport's colour, drawn as a dot before the title, which always names it too. */
  readonly dot?: string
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
  const { fontScale } = useWindowDimensions()
  const box = markSize(20, fontScale)
  const tick = markSize(14, fontScale)
  const dot = markSize(8, fontScale)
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
              style={{ width: box, height: box }}
              className={`items-center justify-center rounded-sm border-2 ${checked ? 'border-accent bg-accent' : 'border-muted'}`}
            >
              {checked ? (
                <View style={{ width: tick, height: tick }}>
                  <Icon
                    name="check"
                    className="size-full"
                    colorClassName="accent-accent-foreground"
                  />
                </View>
              ) : null}
            </View>
            {choice.dot === undefined ? null : (
              <View
                style={{ width: dot, height: dot }}
                className={`rounded-full ${choice.dot}`}
              />
            )}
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
