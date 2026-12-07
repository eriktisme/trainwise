import { type ReactNode, startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { Button } from '@/ui/button'
import { Text } from '@/ui/text'

const flip = (showing: 'chart' | 'table') =>
  showing === 'chart' ? 'table' : 'chart'

/**
 * A chart with its heading, the sentence that says what it shows, its
 * legend, and a link that swaps it for the same values as a table.
 */
export function ChartSection({
  title,
  summary,
  legend,
  chart,
  table,
  testID,
}: {
  readonly title: string
  /** What the chart shows, in a sentence, for everyone. */
  readonly summary: string
  readonly legend?: ReactNode
  readonly chart: ReactNode
  readonly table: ReactNode
  readonly testID?: string
}) {
  const [showing, toggle] = useActionState(flip, 'chart')
  return (
    <View testID={testID} className="gap-2">
      <Text variant="heading">{title}</Text>
      <Text>{summary}</Text>
      {showing === 'chart' ? (
        <>
          {legend}
          {chart}
        </>
      ) : (
        table
      )}
      <Button
        testID={testID === undefined ? undefined : `${testID}-toggle`}
        variant="plain"
        label={showing === 'chart' ? 'Show as a table' : 'Show as a chart'}
        onPress={() => startTransition(toggle)}
      />
    </View>
  )
}
