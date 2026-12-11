import { Text, View } from 'react-native'

import { Stacking } from '@/ui/stacking'

export interface TableRow {
  /** The row's name, such as the week or the day. */
  readonly label: string
  /** One value for each of the table's columns after the first. */
  readonly values: readonly string[]
}

/**
 * A chart's values as a table, the way to read every number without seeing
 * the chart. VoiceOver reads each row as one line, its name and then each
 * column's name with its value. At the accessibility text sizes a row stacks
 * into a list, so no column is squeezed to a letter.
 */
export function ChartTable(props: ChartTableProps) {
  return (
    <Stacking>
      {(stacked) => <ChartTableContent {...props} stacked={stacked} />}
    </Stacking>
  )
}

interface ChartTableProps {
  /** The heading of the first column, then one for each value. */
  readonly columns: readonly string[]
  readonly rows: readonly TableRow[]
  readonly testID?: string
}

function ChartTableContent({
  columns,
  rows,
  testID,
  stacked,
}: ChartTableProps & { readonly stacked: boolean }) {
  const [first, ...rest] = columns
  return (
    <View testID={testID}>
      {stacked ? null : (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="flex-row border-b border-border pb-1.5"
        >
          <Text className="flex-[1.4] font-sans text-xs font-semibold text-muted">
            {first}
          </Text>
          {rest.map((column) => (
            <Text
              key={column}
              className="flex-1 pl-2 text-right font-sans text-xs font-semibold text-muted"
            >
              {column}
            </Text>
          ))}
        </View>
      )}
      {rows.map((row) => (
        <View
          key={row.label}
          accessible
          accessibilityLabel={[
            row.label,
            ...row.values.map(
              (value, index) => `${rest[index] ?? ''} ${value}`
            ),
          ].join(', ')}
          className={`min-h-11 border-b border-border py-2 ${stacked ? 'gap-0.5' : 'flex-row items-center'}`}
        >
          <Text
            className={`font-sans text-sm font-medium text-foreground ${stacked ? '' : 'flex-[1.4]'}`}
          >
            {row.label}
          </Text>
          {row.values.map((value, index) =>
            stacked ? (
              <Text
                key={rest[index]}
                className="font-sans text-sm text-foreground tabular-nums"
              >
                {`${rest[index] ?? ''} ${value}`}
              </Text>
            ) : (
              <Text
                key={rest[index]}
                className="flex-1 pl-2 text-right font-sans text-sm text-foreground tabular-nums"
              >
                {value}
              </Text>
            )
          )}
        </View>
      ))}
    </View>
  )
}
