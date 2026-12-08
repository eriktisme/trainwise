import { useWindowDimensions, View } from 'react-native'

import { Icon } from '@/ui/icon'
import { stacks } from '@/ui/layout'
import type { Sport } from '@/ui/sport'
import { Text } from '@/ui/text'

import {
  type Comparison,
  comparisonHeadline,
  type StepRow,
  stepRows,
} from './compare'

/** "Done as planned · 3 of 3 blocks on pace", with a mark that is not colour alone. */
export function ComparisonHeadline({
  comparison,
  sport,
}: {
  readonly comparison: Comparison
  readonly sport: Sport
}) {
  const completed = comparison.completion === 'completed'
  return (
    <View testID="comparison-headline" className="flex-row items-start gap-1.5">
      {/* Beside the first line when the headline wraps. */}
      <Icon
        name={completed ? 'check' : 'caution'}
        className="mt-1 size-4"
        colorClassName={completed ? 'accent-positive' : 'accent-caution'}
      />
      <Text
        className={`flex-1 font-semibold ${completed ? 'text-positive' : 'text-caution'}`}
      >
        {comparisonHeadline(comparison, sport)}
      </Text>
    </View>
  )
}

const spokenOf = (row: StepRow) =>
  row.planned === ''
    ? `${row.name}: not done`
    : `${row.name}: planned ${row.planned}, done ${row.done}, ${row.words}`

function Row({
  row,
  stacked,
}: {
  readonly row: StepRow
  readonly stacked: boolean
}) {
  const onTarget = row.verdict === 'on-target'
  const done = (
    <View
      className={
        stacked ? 'flex-row flex-wrap items-baseline gap-x-2' : 'flex-1 gap-0.5'
      }
    >
      <View className="flex-row items-center gap-1">
        {onTarget ? (
          <Icon
            name="check"
            className="size-3.5"
            colorClassName="accent-positive"
          />
        ) : null}
        <Text
          className={`font-semibold tabular-nums ${onTarget ? 'text-positive' : ''}`}
        >
          {row.done}
        </Text>
      </View>
      {row.words === '' ? null : <Text variant="caption">{row.words}</Text>}
    </View>
  )
  return (
    <View
      testID="step-row"
      accessible
      accessibilityLabel={spokenOf(row)}
      className={`border-b border-border py-2.5 ${stacked ? 'gap-1' : 'flex-row items-start gap-3'}`}
    >
      <Text className={`font-medium ${stacked ? '' : 'flex-1'}`}>
        {row.name}
      </Text>
      {stacked && row.planned === '' ? null : (
        <Text
          tone="muted"
          className={`tabular-nums ${stacked ? '' : 'flex-1'}`}
        >
          {stacked ? `Planned ${row.planned}` : row.planned}
        </Text>
      )}
      {done}
    </View>
  )
}

/** Each planned step next to what was done in it, or why it cannot be shown yet. */
export function StepByStep({
  comparison,
  sport,
}: {
  readonly comparison: Comparison
  readonly sport: Sport
}) {
  const { fontScale } = useWindowDimensions()
  const stacked = stacks(fontScale)
  const rows =
    comparison.steps === null ? [] : stepRows(comparison.steps, sport)
  return (
    <View testID="step-by-step" className="gap-1.5">
      <Text variant="heading" accessibilityRole="header">
        Step by step
      </Text>
      {rows.length === 0 ? (
        <Text variant="caption">
          Intervals.icu tells the steps apart by the laps your watch records, a
          minute or so after it syncs. One recorded without laps has only the
          totals above.
        </Text>
      ) : (
        <View>
          {stacked ? null : (
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              className="flex-row gap-3 border-b border-border pb-1.5"
            >
              {['Step', 'Planned', 'Done'].map((heading) => (
                <Text
                  key={heading}
                  variant="label"
                  tone="muted"
                  className="flex-1"
                >
                  {heading}
                </Text>
              ))}
            </View>
          )}
          {rows.map((row, index) => (
            // Names repeat, as every recovery is "Recovery".
            <Row key={index} row={row} stacked={stacked} />
          ))}
        </View>
      )}
    </View>
  )
}
