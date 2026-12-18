import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { ChartTable } from '@/charts/chart-table'
import { useChartColors } from '@/charts/colors'
import { SignChart } from '@/charts/sign-chart'
import { keepTogether } from '@/format/format'
import { Button } from '@/ui/button'
import { Text } from '@/ui/text'

import { type Sign, signChart } from './getting-fitter'

const flip = (showing: 'chart' | 'table') =>
  showing === 'chart' ? 'table' : 'chart'

/** One sign of getting fitter: its name, where it went from and to, green only when better, its chart or table, and what it means. */
export function SignSection({
  sign,
  sport,
}: {
  readonly sign: Sign
  readonly sport: 'running' | 'cycling'
}) {
  const colors = useChartColors()
  const [showing, toggle] = useActionState(flip, 'chart')
  const chart = signChart(sign)
  return (
    <View testID={`sign-${sign.key}`} className="gap-2">
      <View className="gap-0.5">
        <Text variant="heading">{sign.title}</Text>
        <Text
          tone={sign.improved ? 'positive' : undefined}
          className="font-semibold tabular-nums"
        >
          {keepTogether(sign.change)}
        </Text>
      </View>
      {showing === 'chart' ? (
        <SignChart
          testID={`sign-${sign.key}-chart`}
          points={chart.points}
          better={sign.better}
          aim={sign.aim}
          color={sport === 'cycling' ? colors.ride : colors.run}
          from={chart.from}
          to={chart.to}
          label={chart.label}
        />
      ) : (
        <ChartTable
          testID={`sign-${sign.key}-table`}
          columns={['Month', sign.title]}
          rows={chart.rows}
        />
      )}
      <Text>{sign.caption}</Text>
      <Button
        testID={`sign-${sign.key}-toggle`}
        variant="plain"
        label={showing === 'chart' ? 'Show as a table' : 'Show as a chart'}
        onPress={() => startTransition(toggle)}
      />
    </View>
  )
}
