import { Text, View } from 'react-native'

/**
 * What a chart reads out for the point chosen, above the chart.
 * It always takes the height of the longest of `all`, so the chart below
 * stays put as a person drags from a readout on one line to one on two.
 */
export function ChartReadout({
  text,
  all,
  testID,
}: {
  readonly text: string
  /** Every readout the chart can show, `text` among them. */
  readonly all: readonly string[]
  readonly testID: string
}) {
  const longest = all.reduce(
    (most, next) => (next.length > most.length ? next : most),
    text
  )
  return (
    <View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="self-end px-2 py-1.5 opacity-0"
      >
        <Text className="font-sans text-xs">{longest}</Text>
      </View>
      {/* Held to the bottom, so a shorter readout still sits just above the chart. */}
      <View className="absolute inset-x-0 bottom-0 items-end">
        <View testID={testID} className="rounded-md bg-foreground px-2 py-1.5">
          <Text className="font-sans text-xs text-background">{text}</Text>
        </View>
      </View>
    </View>
  )
}
