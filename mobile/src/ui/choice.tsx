import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'

import { rows } from './layout'
import { Stacking } from './stacking'

interface ChoiceProps {
  readonly label: string
  readonly selected: boolean
  readonly onPress: () => void
  /** Radio picks one of a set; checkbox turns this one on or off. */
  readonly kind: 'radio' | 'checkbox'
  /** What VoiceOver says when the words alone lack context, such as "Monday morning". */
  readonly accessibilityLabel?: string
  readonly testID?: string
}

/**
 * A choice shown as a tile. The chosen one has bold words as well as the
 * accent, so it never rests on colour alone, and the border keeps one width
 * so nothing shifts when it is picked.
 */
export function Choice({
  label,
  selected,
  onPress,
  kind,
  accessibilityLabel,
  testID,
}: ChoiceProps) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole={kind}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      className={`min-h-11 flex-1 items-center justify-center rounded-lg border-2 px-1 py-2 active:opacity-70 ${
        selected ? 'border-accent bg-accent-soft' : 'border-border'
      }`}
    >
      <Text
        className={`text-center font-sans text-md text-foreground ${selected ? 'font-semibold' : 'font-normal'}`}
      >
        {label}
      </Text>
    </Pressable>
  )
}

interface ChoiceGridProps<T> {
  readonly items: readonly T[]
  /** How many share a row at the default text size; at the accessibility sizes each has its own. */
  readonly columns: number
  readonly render: (item: T) => ReactNode
  readonly keyOf: (item: T) => string
}

/** Choices in even rows, which give way to one a row as the text grows. */
export function ChoiceGrid<T>({
  items,
  columns,
  render,
  keyOf,
}: ChoiceGridProps<T>) {
  return (
    <Stacking>
      {(stacked) => (
        <View className="gap-1.5">
          {rows(items, stacked ? 1 : columns).map((row) => (
            <View key={row.map(keyOf).join()} className="flex-row gap-1.5">
              {row.map((item) => (
                <View key={keyOf(item)} className="flex-1 flex-row">
                  {render(item)}
                </View>
              ))}
              {/* Fills the last row, so its tiles keep the width of the ones above. */}
              {Array.from(
                { length: (stacked ? 1 : columns) - row.length },
                (_, index) => (
                  <View key={`gap-${index}`} className="flex-1" />
                )
              )}
            </View>
          ))}
        </View>
      )}
    </Stacking>
  )
}
