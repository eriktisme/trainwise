import { Pressable, Text, View } from 'react-native'

import { Stacking } from './stacking'

interface SegmentedControlProps<T extends string> {
  /** The choices, each shown as its own words. */
  readonly options: readonly T[]
  readonly value: T
  readonly onChange: (value: T) => void
  /** Names the choice for VoiceOver, such as "Sport", when it picks a value rather than a view. */
  readonly label?: string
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
  label,
}: SegmentedControlProps<T>) {
  return (
    <Stacking>
      {(stacked) => (
        <View
          accessibilityRole={label === undefined ? undefined : 'radiogroup'}
          accessibilityLabel={label}
          className={`gap-1 rounded-md bg-surface p-1 ${stacked ? '' : 'flex-row'}`}
        >
          {options.map((option) => {
            const selected = option === value
            return (
              <Pressable
                key={option}
                accessibilityRole={label === undefined ? 'button' : 'radio'}
                accessibilityLabel={option}
                accessibilityState={
                  label === undefined ? { selected } : { checked: selected }
                }
                onPress={() => onChange(option)}
                className={`min-h-11 shrink grow basis-auto items-center justify-center rounded-sm border px-2 py-2 ${
                  // Raised, outlined and bold, so it stands out in the dark theme too, where the fills are close.
                  selected
                    ? 'border-border bg-background dark:border-muted dark:bg-sheet-raised'
                    : 'border-transparent active:opacity-70'
                }`}
              >
                <Text
                  // Each choice is as wide as its word, and a word never breaks; on a narrow phone it shrinks a little instead.
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  className={`text-center font-sans text-md text-foreground ${selected ? 'font-semibold' : 'font-medium'}`}
                >
                  {option}
                </Text>
              </Pressable>
            )
          })}
        </View>
      )}
    </Stacking>
  )
}
