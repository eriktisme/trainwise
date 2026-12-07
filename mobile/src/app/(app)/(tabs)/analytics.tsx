import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import {
  describeHours,
  hoursChartLabel,
  hoursRows,
  type Range,
  RANGE_WEEKS,
  RANGES,
  rangeStart,
  SPORTS,
  weeklyHours,
} from '@/analytics/hours'
import { ChartSection } from '@/charts/chart-section'
import { ChartTable } from '@/charts/chart-table'
import { HoursChart } from '@/charts/hours-chart'
import { Legend } from '@/charts/legend'
import { TrendChart } from '@/charts/trend-chart'
import { type Condition, conditionOf } from '@/condition/condition'
import {
  conditionRows,
  daysSince,
  describeTrend,
  spanOf,
  trendChartLabel,
} from '@/condition/describe'
import {
  LOADS_PENDING,
  readTraining,
  TRAINING_TABLES,
} from '@/condition/training'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { updateState } from '@/db/schema'
import { useToday } from '@/format/today'
import { NotYet } from '@/update/not-yet'
import { screenState } from '@/update/screen-state'
import { Screen } from '@/ui/screen'
import { SegmentedControl } from '@/ui/segmented-control'
import { SPORT_FILLS, sportLabel } from '@/ui/sport'
import { Text } from '@/ui/text'

const readUpdate = (db: Database) => db.select().from(updateState).get()

const UPDATE_TABLES = [updateState]

const choose = (_: Range, next: Range): Range => next

export default function Analytics() {
  const rows = useLiveQuery(readTraining, TRAINING_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const [range, chooseRange] = useActionState(choose, '3 months')
  const state = screenState(rows.length > 0, update)

  return (
    <Screen title="Analytics">
      {state === 'ready' ? (
        <>
          <SegmentedControl
            options={RANGES}
            value={range}
            onChange={(next) => startTransition(() => chooseRange(next))}
          />
          {/* Keyed by range, so a day or week pressed in one range is not carried into another. */}
          <Charts key={range} rows={rows} range={range} />
        </>
      ) : (
        <NotYet
          state={state}
          empty={{
            title: 'No analytics yet',
            message:
              'Your fitness, fatigue and form show up here once your training history is in.',
          }}
        />
      )}
    </Screen>
  )
}

function Charts({
  rows,
  range,
}: {
  readonly rows: ReturnType<typeof readTraining>
  readonly range: Range
}) {
  const today = useToday()
  const weeks = RANGE_WEEKS[range]
  const start = rangeStart(weeks, today)
  const days = conditionOf(rows, today)
  const hours = weeklyHours(rows, weeks, today)
  const trained = SPORTS.filter((sport) =>
    hours.some((week) => week.seconds[sport] > 0)
  )

  return (
    <View className="gap-5 pt-1">
      {days === undefined ? (
        <View testID="fitness-and-fatigue" className="gap-2">
          <Text variant="heading">Fitness and fatigue</Text>
          <Text testID="loads-pending">{LOADS_PENDING}</Text>
        </View>
      ) : (
        <FitnessAndFatigue
          shown={daysSince(days, start)}
          start={start}
          range={range}
          today={today}
        />
      )}
      <ChartSection
        testID="hours-by-sport"
        title="Hours per week, by sport"
        summary={describeHours(hours)}
        legend={
          <Legend
            items={trained.map((sport) => ({
              label: sportLabel[sport],
              color: SPORT_FILLS[sport],
              mark: 'square',
            }))}
          />
        }
        chart={
          <HoursChart
            weeks={hours}
            label={hoursChartLabel(hours)}
            today={today}
            sports={trained}
          />
        }
        table={
          <ChartTable
            testID="hours-table"
            columns={[
              'Week of',
              ...trained.map((sport) => sportLabel[sport]),
              'Total',
            ]}
            rows={hoursRows(hours, today, trained).map((row) => ({
              label: row.week,
              values: [...row.sports, row.total],
            }))}
          />
        }
      />
    </View>
  )
}

function FitnessAndFatigue({
  shown,
  start,
  range,
  today,
}: {
  readonly shown: readonly Condition[]
  readonly start: Date
  readonly range: Range
  readonly today: Date
}) {
  const span = spanOf(shown, start, range)
  return (
    <ChartSection
      testID="fitness-and-fatigue"
      title="Fitness and fatigue"
      summary={describeTrend(shown, span) ?? ''}
      legend={
        <Legend
          items={[
            { label: 'Fitness', color: 'bg-fitness', mark: 'line' },
            { label: 'Fatigue', color: 'bg-fatigue', mark: 'dashed' },
          ]}
        />
      }
      chart={
        <TrendChart
          days={shown}
          label={trendChartLabel(shown, span)}
          today={today}
        />
      }
      table={
        <ChartTable
          testID="fitness-table"
          columns={['Day', 'Fitness', 'Fatigue', 'Form', 'Week’s top Fatigue']}
          rows={conditionRows(shown).map((row) => ({
            label: row.day,
            values: [row.fitness, row.fatigue, row.form, row.peakFatigue],
          }))}
        />
      }
    />
  )
}
