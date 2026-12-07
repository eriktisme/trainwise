import { Text, View } from 'react-native'

export interface LegendItem {
  readonly label: string
  /** The mark's colour, as a background class such as `bg-run`. */
  readonly color: string
  /** A line key for a line chart, dashed for a dashed line; a square for bars. */
  readonly mark: 'line' | 'dashed' | 'square'
}

const MARKS = {
  line: 'h-0.5 w-3.5',
  square: 'size-2.5',
} as const

/**
 * What each colour stands for, by name, so no one has to tell the colours
 * apart to read the chart. The chart's own label already says this to
 * VoiceOver, so the legend is hidden from it.
 */
export function Legend({ items }: { readonly items: readonly LegendItem[] }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="flex-row flex-wrap gap-x-3.5 gap-y-1"
    >
      {items.map(({ label, color, mark }) => (
        <View key={label} className="flex-row items-center gap-1.5">
          {mark === 'dashed' ? (
            <View className="w-3.5 flex-row justify-between">
              <View className={`h-0.5 w-1.5 ${color}`} />
              <View className={`h-0.5 w-1.5 ${color}`} />
            </View>
          ) : (
            <View className={`${MARKS[mark]} ${color}`} />
          )}
          <Text className="font-sans text-xs text-muted">{label}</Text>
        </View>
      ))}
    </View>
  )
}
