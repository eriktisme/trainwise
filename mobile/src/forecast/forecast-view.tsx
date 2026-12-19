import { useWindowDimensions, View } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'

import { ChartSection } from '@/charts/chart-section'
import { ChartTable } from '@/charts/chart-table'
import { useChartColors } from '@/charts/colors'
import { ForecastHistoryChart } from '@/charts/forecast-history-chart'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { ForecastRange } from '@/ui/forecast-range'
import { markSize } from '@/ui/layout'
import { NumberRow } from '@/ui/number-row'
import { SPORT_FILLS } from '@/ui/sport'
import { Stacking } from '@/ui/stacking'
import { firstLineHeight, Text } from '@/ui/text'

import {
  type describeForecast,
  historyChart,
  historyRows,
  historySummary,
  type Outlook,
  type ReasonRow,
  SURE_WORDS,
  type Sure,
} from './describe'
import type { ForecastRow } from './rows'

type Described = ReturnType<typeof describeForecast>

// Each bar's height in points at the default text size, as `h-1.5`, `h-2.5` and `h-3.5` drew them; each is 4 wide with 2 between.
const BARS = [6, 10, 14] as const
const FILLED: Record<Sure, number> = { low: 1, medium: 2, high: 3 }

/**
 * How sure TrainWise is, as a word with three rising bars, as many filled as
 * it is sure; never colour alone. The bars grow with the word, as `Icon` does,
 * so they never sit as specks beside large text.
 */
export function SureChip({
  sure,
  words = SURE_WORDS[sure],
}: {
  readonly sure: Sure
  /** In place of the word for `sure`, such as how sure on two plans. */
  readonly words?: string
}) {
  const { fontScale } = useWindowDimensions()
  const scale = markSize(1, fontScale)
  return (
    <View
      testID="forecast-sure"
      className="flex-row items-center gap-1.5 self-start rounded-full bg-surface py-1 pr-2.5 pl-2"
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ gap: 2 * scale }}
        className="flex-row items-end"
      >
        {BARS.map((height, index) => (
          <View
            key={height}
            style={{ width: 4 * scale, height: height * scale }}
            className={`rounded-sm ${index < FILLED[sure] ? 'bg-foreground' : 'bg-border'}`}
          />
        ))}
      </View>
      <Text variant="label">{words}</Text>
    </View>
  )
}

// A filled circle with a tick, a half-filled one and an empty one, so the outlook never rests on colour.
// It grows with the text, as `Icon` does, and centres on the first line of the Target beside it.
export function OutlookIcon({ outlook }: { readonly outlook: Outlook }) {
  const colors = useChartColors()
  const { fontScale } = useWindowDimensions()
  const ink = outlook === 'unlikely' ? colors.muted : colors.foreground
  const side = markSize(18, fontScale)
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: side,
        height: Math.max(side, firstLineHeight('body', fontScale)),
      }}
      className="justify-center"
    >
      <Svg width={side} height={side} viewBox="0 0 18 18">
        {outlook === 'likely' ? (
          <>
            <Circle cx={9} cy={9} r={7.5} fill={ink} />
            <Path
              d="M5.5 9.2l2.3 2.3 4.6-4.8"
              stroke={colors.background}
              strokeWidth={1.8}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : (
          <>
            <Circle
              cx={9}
              cy={9}
              r={6.8}
              stroke={ink}
              strokeWidth={1.6}
              fill="none"
            />
            {outlook === 'possible' ? (
              <Path d="M9 2.2a6.8 6.8 0 0 1 0 13.6z" fill={ink} />
            ) : null}
          </>
        )}
      </Svg>
    </View>
  )
}

/** The range on the day as the biggest thing on the screen, how sure it is, and every range and Target on one axis. */
export function ForecastSummary({
  described,
  sport,
  inCard = false,
}: {
  readonly described: Described
  readonly sport: 'running' | 'cycling'
  /** Whether it sits in a Card, whose padding narrows the ruler. */
  readonly inCard?: boolean
}) {
  const { range, sure } = described
  if (range === undefined)
    return (
      <View className="gap-3">
        <SureChip sure={sure} />
        <View
          testID="forecast-no-range"
          className="gap-1 rounded-2xl bg-surface p-4"
        >
          <Text variant="heading" accessibilityRole="none">
            {described.outOfReach
              ? 'TrainWise cannot forecast this event'
              : 'Not enough to forecast from yet'}
          </Text>
          <Text tone="muted">
            {described.outOfReach
              ? `TrainWise shows no range rather than a guess. ${inCard ? 'The forecast says why.' : 'Why is below.'}`
              : `TrainWise shows no range rather than a guess. ${inCard ? 'The forecast says what would help most.' : 'What would help most is below.'}`}
          </Text>
        </View>
      </View>
    )
  return (
    <View className="gap-4">
      <View className="gap-1.5">
        <SureChip sure={sure} />
        <View
          accessible
          accessibilityLabel={`${range.spoken}, if you follow your plan.`}
          className="gap-1 pt-1"
        >
          <Text variant="caption">On the day</Text>
          <Text
            testID="forecast-range"
            variant="title"
            accessibilityRole="none"
            className="tabular-nums"
          >
            {range.words}
          </Text>
          <Text tone="muted">
            {`${range.likely}, if you follow your plan.`}
          </Text>
        </View>
      </View>
      <ForecastRange
        testID="forecast-ruler"
        rows={range.rows}
        marks={range.marks}
        axis={range.axis}
        sport={sport}
        label={range.label}
        inCard={inCard}
      />
    </View>
  )
}

/** Each Target and how likely it is, in words beside an icon. */
export function ForecastTargets({
  targets,
}: {
  readonly targets: Described['targets']
}) {
  if (targets.length === 0) return null
  return (
    <View testID="forecast-targets" className="gap-1">
      <Text variant="heading">Your targets</Text>
      <View>
        {targets.map((target) => (
          // At the accessibility text sizes the outlook moves under the Target, or it squeezes the Target until a word or time breaks.
          <Stacking key={target.name}>
            {(stacked) => (
              <View
                accessible
                accessibilityLabel={`${target.spoken}: ${target.words.toLowerCase()}`}
                className={`min-h-11 flex-row gap-3 border-b border-border py-2.5 ${stacked ? 'items-start' : 'items-center'}`}
              >
                <OutlookIcon outlook={target.outlook} />
                <View
                  className={`flex-1 gap-1 ${stacked ? '' : 'flex-row items-center'}`}
                >
                  <Text
                    className={`font-medium tabular-nums ${stacked ? '' : 'flex-1'}`}
                  >
                    {target.name}
                  </Text>
                  <Text className="font-semibold">{target.words}</Text>
                </View>
              </View>
            )}
          </Stacking>
        ))}
      </View>
    </View>
  )
}

/** One list of reasons as rows that lead with their number, under its heading; nothing when it is empty. */
export function ForecastReasons({
  title,
  items,
  sport,
  testID,
}: {
  readonly title: string
  readonly items: readonly ReasonRow[]
  /** Whose colour fills a bar of a share, such as the longest run against what the distance needs. */
  readonly sport: 'running' | 'cycling'
  readonly testID?: string
}) {
  if (items.length === 0) return null
  return (
    <View testID={testID} className="gap-1">
      <Text variant="heading">{title}</Text>
      <View>
        {items.map(({ number, words, bar }) => (
          <NumberRow
            key={words}
            number={number}
            words={words}
            className="border-b border-border"
          >
            {bar?.kind === 'share' ? (
              <View className="h-2.5 overflow-hidden rounded-full border border-muted">
                <View
                  className={`h-full ${SPORT_FILLS[sport]}`}
                  style={{ width: `${bar.share * 100}%` }}
                />
              </View>
            ) : bar?.kind === 'count' ? (
              <View className="flex-row gap-0.5">
                {Array.from({ length: bar.of }, (_, at) => (
                  <View
                    key={at}
                    className={`h-2 flex-1 rounded-sm ${at < bar.done ? 'bg-foreground' : 'bg-border'}`}
                  />
                ))}
              </View>
            ) : null}
          </NumberRow>
        ))}
      </View>
    </View>
  )
}

/** How the range on the day moved week by week, as a band chart with a table behind a tap. */
export function ForecastHistory({
  forecast,
  described,
  sport,
  today,
}: {
  readonly forecast: ForecastRow
  readonly described: Described
  readonly sport: 'running' | 'cycling'
  readonly today: string
}) {
  const summary = historySummary(forecast.history)
  const drawing = historyChart(forecast.history, today)
  if (summary === undefined || drawing === undefined) return null
  return (
    <ChartSection
      testID="forecast-history"
      title="How it moved"
      summary={summary}
      chart={
        <ForecastHistoryChart
          drawing={drawing}
          marks={described.range?.marks ?? []}
          sport={sport}
          label={`How your forecast on the day moved, from ${drawing.from} to ${drawing.to}. ${summary}`}
        />
      }
      table={
        <ChartTable
          testID="forecast-history-table"
          columns={['Week', 'On the day', 'Likely', 'How sure']}
          rows={historyRows(forecast.history)}
        />
      }
    />
  )
}

/** In place of the range while a change to the Goal Event is on its way, since the stored Forecast is for it as it was. */
export function ForecastChanged() {
  return (
    <View
      testID="forecast-changed"
      className="gap-1 rounded-2xl bg-surface p-4"
    >
      <Text variant="heading" accessibilityRole="none">
        Your forecast is being worked out again after your change
      </Text>
      <Text tone="muted">
        It shows here once TrainWise has your change, with how sure it is.
      </Text>
    </View>
  )
}

/** Race week's short Forecast: the range on the day, how sure, and the Targets in one line, opening the whole Forecast. */
export function RaceForecastCard({
  forecast,
  onOpen,
}: {
  readonly forecast: Described | 'changed'
  readonly onOpen: () => void
}) {
  const range = forecast === 'changed' ? undefined : forecast.range
  return (
    <Card>
      <View testID="race-forecast" className="gap-2">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Text variant="heading">Forecast</Text>
          {forecast === 'changed' ? null : <SureChip sure={forecast.sure} />}
        </View>
        {forecast === 'changed' ? (
          <Text tone="muted">
            Your forecast is being worked out again after your change.
          </Text>
        ) : range === undefined ? (
          <Text tone="muted">
            {forecast.range === undefined && forecast.outOfReach
              ? 'TrainWise cannot forecast this event.'
              : 'Not enough to forecast from yet.'}
          </Text>
        ) : (
          <View
            accessible
            accessibilityLabel={[`${range.spoken}.`, forecast.line].join(' ')}
            className="gap-1"
          >
            <Text
              variant="title"
              accessibilityRole="none"
              className="tabular-nums"
            >
              {range.words}
            </Text>
            <Text testID="race-forecast-targets" tone="muted">
              {[`${range.likely}.`, forecast.line]
                .filter((part) => part !== '')
                .join(' ')}
            </Text>
          </View>
        )}
        <Button
          testID="race-forecast-open"
          variant="plain"
          label="See the whole forecast"
          onPress={onOpen}
        />
      </View>
    </Card>
  )
}
