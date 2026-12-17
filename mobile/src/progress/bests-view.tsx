import type { PowerCurvePoint } from '@repo/contracts'
import { router } from 'expo-router'
import { Text as NativeText, Pressable, View } from 'react-native'
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg'

import { useChartColors } from '@/charts/colors'
import { Legend } from '@/charts/legend'
import { niceAxis } from '@/charts/scale'
import { formatLongMonth, formatPower } from '@/format/format'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

import {
  type Best,
  bestLine,
  effortValue,
  gainLine,
  MEASURES,
  measureName,
  measureTitle,
  type NewBest,
} from './bests'

/** The green card for new bests: each one, and how it beat the best before it. */
export function NewBestCard({
  bests,
  now,
}: {
  readonly bests: readonly NewBest[]
  readonly now: Date
}) {
  if (bests.length === 0) return null
  const lines = bests.map((best) => ({
    key: `${best.sport}-${best.measure}`,
    best: capitalised(bestLine(best.sport, best.measure, best.effort)),
    gain: gainLine(best, now),
  }))
  return (
    <View
      testID="new-best"
      accessible
      accessibilityLabel={`New best: ${lines.map(({ best, gain }) => `${best}, ${gain}`).join('. ')}`}
      className="gap-2 rounded-2xl bg-positive-soft p-4"
    >
      <View className="flex-row items-start gap-2">
        <Icon
          name="celebrate"
          size={20}
          line="label"
          colorClassName="accent-positive"
        />
        <Text variant="label" tone="positive">
          {bests.length === 1 ? 'New best' : 'New bests'}
        </Text>
      </View>
      {lines.map(({ key, best, gain }) => (
        <View key={key} className="gap-0.5">
          <Text className="font-semibold tabular-nums">{best}</Text>
          <Text variant="caption">{gain}</Text>
        </View>
      ))}
    </View>
  )
}

const capitalised = (line: string) =>
  line.charAt(0).toUpperCase() + line.slice(1)

/** A sport's bests over the last 12 months, each row opening the Activity it came from. */
export function BestRows({
  bests,
  now,
}: {
  readonly bests: readonly Best[]
  readonly now: Date
}) {
  return (
    <View testID="best-rows">
      {bests.map((best, index) => (
        <BestRow
          key={best.measure}
          best={best}
          now={now}
          last={index === bests.length - 1}
        />
      ))}
    </View>
  )
}

function BestRow({
  best,
  now,
  last,
}: {
  readonly best: Best
  readonly now: Date
  readonly last: boolean
}) {
  const { sport, measure, effort, isNew } = best
  const title = measureTitle(sport, measure)
  const value =
    effort === undefined ? undefined : effortValue(sport, effort.value)
  const when =
    effort === undefined ? 'Not yet' : formatLongMonth(effort.at, now)
  const row = `min-h-11 flex-row items-center gap-3 py-3 ${last ? '' : 'border-b border-border'}`
  const content = (
    <Stacking>
      {(stacked) => (
        <View
          className={`flex-1 gap-1 ${stacked ? '' : 'flex-row items-center'}`}
        >
          <View className="flex-1 gap-0.5">
            <Text className="font-medium">{title}</Text>
            <Text variant="caption">{when}</Text>
          </View>
          <View className="flex-row items-center gap-2">
            {isNew ? <NewPill /> : null}
            {value === undefined ? null : (
              <Text className="font-semibold tabular-nums">{value}</Text>
            )}
          </View>
        </View>
      )}
    </Stacking>
  )
  if (effort === undefined)
    return (
      <View
        testID={`best-${sport}-${measure}`}
        accessible
        accessibilityLabel={`${title}, not yet`}
        className={row}
      >
        {content}
      </View>
    )
  return (
    <Pressable
      testID={`best-${sport}-${measure}`}
      accessibilityRole="button"
      accessibilityLabel={[
        title,
        value,
        isNew ? 'new' : undefined,
        `set in ${when}`,
      ]
        .filter((part) => part !== undefined)
        .join(', ')}
      accessibilityHint="Opens the Activity it came from"
      onPress={() =>
        router.push({
          pathname: '/activity/[id]',
          params: { id: effort.activityId, from: 'Bests' },
        })
      }
      className={`${row} active:opacity-70`}
    >
      {content}
      <Icon name="forward" size={18} colorClassName="accent-muted" />
    </Pressable>
  )
}

/** The green "New" pill on a best set in the last four weeks. */
function NewPill() {
  return (
    <View className="rounded-full bg-positive-soft px-2 py-0.5">
      <NativeText className="font-sans text-xs font-semibold text-positive">
        New
      </NativeText>
    </View>
  )
}

// The drawing's own units; it stretches to the screen's width and keeps this shape.
const WIDTH = 288
const HEIGHT = 160
const LEFT = 46
const RIGHT = 276
const TOP = 8
const BOTTOM = 134

const describeCurve = (curve: readonly PowerCurvePoint[]) =>
  curve
    .map(
      ({ seconds, watts }) =>
        `${measureName('ride', seconds)} ${formatPower(watts)}`
    )
    .join(', ')

/**
 * A ride's best power for each duration over the last 12 months, as a solid
 * line, against the 12 months before as a dashed one. The durations sit
 * evenly apart, shortest first, as the rows below list them.
 */
export function PowerCurveChart({
  thisYear,
  lastYear,
}: {
  readonly thisYear: readonly PowerCurvePoint[]
  readonly lastYear: readonly PowerCurvePoint[]
}) {
  return (
    <Stacking>
      {(stacked) => (
        <PowerCurveContent
          thisYear={thisYear}
          lastYear={lastYear}
          stacked={stacked}
        />
      )}
    </Stacking>
  )
}

function PowerCurveContent({
  thisYear,
  lastYear,
  stacked,
}: {
  readonly thisYear: readonly PowerCurvePoint[]
  readonly lastYear: readonly PowerCurvePoint[]
  readonly stacked: boolean
}) {
  const colors = useChartColors()
  const durations = MEASURES.ride
  const watts = [...thisYear, ...lastYear].map((point) => point.watts)
  if (watts.length === 0) return null
  // From zero, so a few watts between durations never look like a cliff.
  const axis = niceAxis(0, Math.max(...watts))
  const x = (seconds: number) =>
    LEFT +
    ((RIGHT - LEFT) * durations.indexOf(seconds)) / (durations.length - 1)
  const y = (value: number) =>
    BOTTOM - ((BOTTOM - TOP) * (value - axis.lo)) / (axis.hi - axis.lo)
  const along = (curve: readonly PowerCurvePoint[]) =>
    curve
      .map(
        ({ seconds, watts: value }) =>
          `${x(seconds).toFixed(1)},${y(value).toFixed(1)}`
      )
      .join(' ')
  // At the accessibility text sizes the 10-point ticks cannot grow, so the rows carry the values instead.
  const ticks = !stacked
  const label =
    lastYear.length === 0
      ? `Best power over the last 12 months: ${describeCurve(thisYear)}.`
      : `Best power over the last 12 months: ${describeCurve(thisYear)}. The 12 months before: ${describeCurve(lastYear)}.`

  return (
    <View className="gap-2">
      <Legend
        items={[
          { label: 'Last 12 months', color: 'bg-ride', mark: 'line' },
          ...(lastYear.length === 0
            ? []
            : [
                {
                  label: 'The 12 months before',
                  color: 'bg-muted',
                  mark: 'dashed' as const,
                },
              ]),
        ]}
      />
      <View
        testID="power-curve"
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        className="w-full"
        style={{ aspectRatio: WIDTH / HEIGHT }}
      >
        <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
          {axis.ticks.map((tick) => (
            <Line
              key={`grid-${tick}`}
              x1={LEFT}
              x2={RIGHT}
              y1={y(tick)}
              y2={y(tick)}
              stroke={colors.border}
              strokeWidth={1}
            />
          ))}
          {ticks
            ? axis.ticks.map((tick) => (
                <SvgText
                  key={`tick-${tick}`}
                  x={LEFT - 6}
                  y={y(tick) + 3.5}
                  fontSize={10}
                  fontFamily="Inter"
                  fill={colors.muted}
                  textAnchor="end"
                >
                  {formatPower(tick)}
                </SvgText>
              ))
            : null}
          {ticks
            ? durations.map((seconds, index) => (
                <SvgText
                  key={`duration-${seconds}`}
                  x={x(seconds)}
                  y={HEIGHT - 6}
                  fontSize={10}
                  fontFamily="Inter"
                  fill={colors.muted}
                  textAnchor={
                    index === 0
                      ? 'start'
                      : index === durations.length - 1
                        ? 'end'
                        : 'middle'
                  }
                >
                  {measureName('ride', seconds)}
                </SvgText>
              ))
            : null}
          {lastYear.length > 1 ? (
            <Polyline
              points={along(lastYear)}
              fill="none"
              stroke={colors.muted}
              strokeWidth={1.5}
              strokeDasharray="4 4"
              strokeLinejoin="round"
            />
          ) : null}
          {thisYear.length > 1 ? (
            <Polyline
              points={along(thisYear)}
              fill="none"
              stroke={colors.ride}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null}
          {thisYear.map(({ seconds, watts: value }) => (
            <Circle
              key={`point-${seconds}`}
              cx={x(seconds)}
              cy={y(value)}
              r={3.5}
              fill={colors.ride}
              stroke={colors.background}
              strokeWidth={1.5}
            />
          ))}
        </Svg>
      </View>
      {ticks ? null : (
        <Text variant="caption">
          5 s to 1 h, left to right. Every value is in the rows below.
        </Text>
      )}
    </View>
  )
}
