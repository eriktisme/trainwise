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
import { conditionByDay } from '@/condition/condition'
import {
  conditionRows,
  daysSince,
  describeTrend,
  spanOf,
  trendChartLabel,
} from '@/condition/describe'
import type { Database } from '@/db/database'
import { useToday } from '@/format/today'
import { useLiveQuery } from '@/db/live-query'
import { activities, updateState } from '@/db/schema'
import { NotYet } from '@/update/not-yet'
import { screenState } from '@/update/screen-state'
import { Screen } from '@/ui/screen'
import { SegmentedControl } from '@/ui/segmented-control'
import { SPORT_FILLS, sportLabel } from '@/ui/sport'

const readActivities = (db: Database) =>
  db
    .select({
      sport: activities.sport,
      startedAt: activities.startedAt,
      durationSeconds: activities.durationSeconds,
      trainingLoad: activities.trainingLoad,
    })
    .from(activities)
    .all()

const readUpdate = (db: Database) => db.select().from(updateState).get()

const TABLES = [activities]
const UPDATE_TABLES = [updateState]

const choose = (_: Range, next: Range): Range => next

export default function Analytics() {
  const rows = useLiveQuery(readActivities, TABLES)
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
          <Charts rows={rows} range={range} />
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
  readonly rows: ReturnType<typeof readActivities>
  readonly range: Range
}) {
  const today = useToday()
  const weeks = RANGE_WEEKS[range]
  const start = rangeStart(weeks, today)
  const shown = daysSince(conditionByDay(rows, today), start)
  const span = spanOf(shown, start, range)
  const hours = weeklyHours(rows, weeks, today)
  const trained = SPORTS.filter((sport) =>
    hours.some((week) => week.seconds[sport] > 0)
  )

  return (
    <View className="gap-5 pt-1">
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
        chart={<TrendChart days={shown} label={trendChartLabel(shown, span)} />}
        table={
          <ChartTable
            testID="fitness-table"
            columns={['Day', 'Fitness', 'Fatigue', 'Form']}
            rows={conditionRows(shown).map((row) => ({
              label: row.day,
              values: [row.fitness, row.fatigue, row.form],
            }))}
          />
        }
      />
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
        chart={<HoursChart weeks={hours} label={hoursChartLabel(hours)} />}
        table={
          <ChartTable
            testID="hours-table"
            columns={[
              'Week of',
              ...trained.map((sport) => sportLabel[sport]),
              'Total',
            ]}
            rows={hoursRows(hours, trained).map((row) => ({
              label: row.week,
              values: [...row.sports, row.total],
            }))}
          />
        }
      />
    </View>
  )
}
