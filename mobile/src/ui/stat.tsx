import { Children, type ReactNode, use } from 'react'
import { Text, useWindowDimensions, View } from 'react-native'

import { InCard } from './card'
import { itemsPerRow, rows, rowWidth } from './layout'

interface StatProps {
  /** What the number is, such as Fitness. */
  readonly label: string
  readonly value: string
  /** What the number means or how it moved, such as "+3 in 4 weeks". */
  readonly detail?: string
}

/** One number that matters, with its name above it and its meaning below. */
export function Stat({ label, value, detail }: StatProps) {
  return (
    <View
      accessible
      accessibilityLabel={[label, value, detail]
        .filter((part) => part !== undefined)
        .join(', ')}
      className="flex-1 gap-0.5 rounded-lg bg-surface px-2.5 py-2.5"
    >
      <Text className="font-sans text-xs text-muted">{label}</Text>
      <Text className="font-sans text-xl font-semibold text-foreground tabular-nums">
        {value}
      </Text>
      {detail === undefined ? null : (
        <Text className="font-sans text-xs text-muted">{detail}</Text>
      )}
    </View>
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
