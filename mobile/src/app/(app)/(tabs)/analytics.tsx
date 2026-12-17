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
import { bestPower, paceAtHeartRate } from '@/analytics/performance'
import { PerformanceTile } from '@/analytics/performance-tile'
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
import { activities, goalEvents, updateState } from '@/db/schema'
import { ForecastRows } from '@/forecast/forecast-rows'
import { FORECAST_TABLES, readForecastStates } from '@/forecast/rows'
import { readGoalEvents } from '@/goal-events/rows'
import { useToday } from '@/format/today'
import { useToday as useCalendarDay } from '@/time-off/today'
import { NotYet } from '@/update/not-yet'
import { screenState } from '@/update/screen-state'
import { readThresholds, THRESHOLD_TABLES } from '@/thresholds/read'
import { TabActions, TabMark, TabStatus } from '@/tabs/tab-top'
import { Screen } from '@/ui/screen'
import { SegmentedControl } from '@/ui/segmented-control'
import { SPORT_FILLS, sportLabel } from '@/ui/sport'
import { StatGrid } from '@/ui/stat'
import { Text } from '@/ui/text'

const readUpdate = (db: Database) => db.select().from(updateState).get()

const UPDATE_TABLES = [updateState]

const readMeasured = (db: Database) =>
  db
    .select({
      sport: activities.sport,
      startedAt: activities.startedAt,
      best20MinutePower: activities.best20MinutePower,
      paceByHeartRate: activities.paceByHeartRate,
    })
    .from(activities)
    .all()

const MEASURED_TABLES = [activities]

const choose = (_: Range, next: Range): Range => next

export default function Analytics() {
  const rows = useLiveQuery(readTraining, TRAINING_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const [range, chooseRange] = useActionState(choose, '3 months')
  const state = screenState(rows.length > 0, update)

  return (
    <Screen
      title="Analytics"
      leading={<TabMark />}
      action={<TabActions from="Analytics" />}
      below={<TabStatus />}
    >
      <Forecasts />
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

const GOAL_EVENT_TABLES = [goalEvents]

// The Goal Events still ahead, each opening its Forecast, as on the Goal Events screen.
function Forecasts() {
  const today = useCalendarDay()
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES).filter(
    ({ date }) => date >= today
  )
  const forecasts = useLiveQuery(readForecastStates, FORECAST_TABLES)
  if (events.length === 0) return null
  return (
    <View testID="analytics-forecasts" className="gap-1 pb-2">
      <Text variant="heading">Forecasts</Text>
      <ForecastRows events={events} forecasts={forecasts} from="Analytics" />
    </View>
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
      <Performance weeks={weeks} start={start} today={today} />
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
          columns={['Day', 'Fitness', 'Fatigue', 'Form', 'Peak']}
          rows={conditionRows(shown).map((row) => ({
            label: row.day,
            values: [row.fitness, row.fatigue, row.form, row.peakFatigue],
          }))}
        />
      }
    />
  )
}

function Performance({
  weeks,
  start,
  today,
}: {
  readonly weeks: number
  readonly start: Date
  readonly today: Date
}) {
  const measured = useLiveQuery(readMeasured, MEASURED_TABLES)
  const thresholds = useLiveQuery(readThresholds, THRESHOLD_TABLES)
  const zones =
    thresholds?.sports.find((sport) => sport.sport === 'running')
      ?.heartRateZones ?? []
  const pace = paceAtHeartRate(measured, zones, weeks, today)
  return (
    <View testID="performance" className="gap-2">
      <Text variant="heading">Pace and power</Text>
      <StatGrid columns={2}>
        <PerformanceTile
          testID="pace-at-heart-rate"
          label={
            pace === undefined
              ? 'Run pace at heart rate'
              : `Run pace at ${pace.bpm} bpm`
          }
          performance={pace}
          empty="No runs with heart rate in this range"
          rangeStart={start}
          weeks={weeks}
          sport="running"
        />
        <PerformanceTile
          testID="best-power"
          label="Best 20 min power"
          performance={bestPower(measured, weeks, today)}
          empty="No rides with power in this range"
          rangeStart={start}
          weeks={weeks}
          sport="cycling"
        />
      </StatGrid>
      <Text variant="caption">
        Pace at one heart rate rises as you get fitter. Each week counts the
        four up to it.
      </Text>
    </View>
  )
}
