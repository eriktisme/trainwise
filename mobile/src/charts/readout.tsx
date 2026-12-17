import { Text, View } from 'react-native'

/**
 * What a chart reads out for the point chosen, above the chart.
 * It always takes the height of the tallest of `all`, so the chart below
 * stays put as a person drags from a readout on one line to one on two.
 */
export function ChartReadout({
  text,
  all,
}: {
  readonly text: string
  /** Every readout the chart can show, `text` among them. */
  readonly all: readonly string[]
}) {
  return (
    <View>
      {/* Every distinct readout, drawn unseen on top of one another, so the row is as tall as the tallest; a count of characters can miss one that wraps sooner. */}
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        className="flex-row opacity-0"
      >
        {[...new Set(all)].map((each) => (
          <View
            key={each}
            className="items-end"
            style={{ width: '100%', marginRight: '-100%' }}
          >
            <View className="px-2 py-1.5">
              <Text className="font-sans text-xs">{each}</Text>
            </View>
          </View>
        ))}
      </View>
      {/* Held to the bottom, so a shorter readout still sits just above the chart. */}
      <View className="absolute inset-x-0 bottom-0 items-end">
        <View className="rounded-md bg-foreground px-2 py-1.5">
          <Text className="font-sans text-xs text-background">{text}</Text>
        </View>
      </View>
    </View>
  )
}
