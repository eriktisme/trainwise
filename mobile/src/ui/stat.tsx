import { Children, type ReactNode, use } from 'react'
import { Pressable, Text, useWindowDimensions, View } from 'react-native'

import { InCard } from './card'
import { Icon } from './icon'
import { itemsPerRow, rows, rowWidth } from './layout'

interface StatProps {
  /** What the number is, such as Fitness. */
  readonly label: string
  readonly value: string
  /** What the number means or how it moved, such as "+2 in 4 weeks". */
  readonly detail?: string
  /** Makes the tile open where the number can be changed, outside the app, and shows an arrow out of a box to say so. */
  readonly onPress?: () => void
  /** What opening it does, when the label alone does not say, such as leaving the app. */
  readonly hint?: string
}

/** One number that matters, with its name above it and its meaning below. */
export function Stat({ label, value, detail, onPress, hint }: StatProps) {
  const name = [label, value, detail]
    .filter((part) => part !== undefined)
    .join(', ')
  const tile = 'flex-1 gap-0.5 rounded-lg bg-surface px-2.5 py-2.5'
  const content = (
    <>
      <View className="flex-row items-start gap-1">
        <Text className="flex-1 font-sans text-xs text-muted">{label}</Text>
        {onPress === undefined ? null : (
          <Icon
            name="external"
            className="size-4"
            colorClassName="accent-muted"
          />
        )}
      </View>
      <Text className="font-sans text-xl font-semibold text-foreground tabular-nums">
        {value}
      </Text>
      {detail === undefined ? null : (
        <Text className="font-sans text-xs text-muted">{detail}</Text>
      )}
    </>
  )
  if (onPress === undefined)
    return (
      <View accessible accessibilityLabel={name} className={tile}>
        {content}
      </View>
    )
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityHint={hint}
      onPress={onPress}
      className={`${tile} active:opacity-70`}
    >
      {content}
    </Pressable>
  )
}

interface StatGridProps {
  /** The most tiles that share a row, when they fit. */
  readonly columns: number
  readonly children: ReactNode
}

/**
 * Stat tiles in equal columns, as many to a row as the screen, a card around
 * them and the text size allow, so a number wraps onto a wider tile instead
 * of breaking mid-digit.
 */
export function StatGrid({ columns, children }: StatGridProps) {
  const { width, fontScale } = useWindowDimensions()
  const perRow = itemsPerRow(rowWidth(width, use(InCard)), fontScale, columns)
  const tiles = Children.toArray(children)
  return (
    <View className="gap-2">
      {rows(tiles, perRow).map((row, index) => (
        <View key={index} className="flex-row gap-2">
          {row}
          {/* Keeps a short last row's tiles as wide as the ones above. */}
          {Array.from({ length: perRow - row.length }, (_, gap) => (
            <View key={`gap-${gap}`} className="flex-1" />
          ))}
        </View>
      ))}
    </View>
  )
}
