import { Pressable, Text, useWindowDimensions, View } from 'react-native'

import { stacks } from './layout'

interface SegmentedControlProps<T extends string> {
  /** The choices, each shown as its own words. */
  readonly options: readonly T[]
  readonly value: T
  readonly onChange: (value: T) => void
}

/**
 * Picks one of a few views of the same thing, such as a time range. The
 * chosen one is raised and bold, not only coloured, and at the accessibility
 * text sizes the choices stack so none is cut off.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: SegmentedControlProps<T>) {
  const { fontScale } = useWindowDimensions()
  return (
    <View
      className={`gap-1 rounded-md bg-surface p-1 ${stacks(fontScale) ? '' : 'flex-row'}`}
    >
      {options.map((option) => {
        const selected = option === value
        return (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityLabel={option}
            accessibilityState={{ selected }}
            onPress={() => onChange(option)}
            className={`min-h-11 flex-1 items-center justify-center rounded-sm px-2 py-2 ${
              // The raised choice is lighter than the track in both themes.
              selected
                ? 'bg-background dark:bg-sheet-raised'
                : 'active:opacity-70'
            }`}
          >
            <Text
              className={`text-center font-sans text-md text-foreground ${selected ? 'font-semibold' : 'font-medium'}`}
            >
              {option}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
