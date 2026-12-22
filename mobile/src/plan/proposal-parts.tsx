import { Text as NativeText, useWindowDimensions, View } from 'react-native'

import { formatWeekday, keepTogether } from '@/format/format'
import { Stacking } from '@/ui/stacking'
import { SPORT_FILLS } from '@/ui/sport'
import { Text } from '@/ui/text'

import { dateOf } from './days'
import type {
  ProposalChange,
  ProposalSide,
  ProposalWeek,
} from './proposal-view'
import { spokenDetail } from './workout'

// An exercise change names the exercises, since its title and minutes stay the same.
const spokenSide = (side: ProposalSide) =>
  `${side.title} · ${side.exerciseNames ?? side.detail}`

/** "Thursday 10 December. Was Easy run, Run · 40 min · zone 2. Now …", for VoiceOver. */
export const spokenChange = (change: ProposalChange): string =>
  spokenDetail(
    `${change.longDay}. Was ${change.before === undefined ? 'nothing planned' : spokenSide(change.before)}. Now ${change.after === undefined ? 'removed' : spokenSide(change.after)}.`
  )

/** "Week of 7 December: load from 235 to 210, time from 3 h 55 to 3 h 30." */
export const spokenWeek = (week: ProposalWeek): string =>
  `${week.label}: load from ${week.load.before} to ${week.load.after}, time from ${week.time.before} to ${week.time.after}.`

// The day column's width in points at the default text size, which holds "Wed".
const DAY_WIDTH = 34

/** "Long run · 1 h 40 · Z2": the title and what the detail says after the Sport, which the dot and the title already name. */
const sideLine = (side: ProposalSide, names: boolean) =>
  keepTogether(
    names && side.exerciseNames !== undefined
      ? `${side.title} · ${side.exerciseNames}`
      : [side.title, ...side.detail.split(' · ').slice(1)].join(' · ')
  )

function SideLine({
  side,
  was,
  names,
}: {
  readonly side: ProposalSide | undefined
  readonly was: boolean
  readonly names: boolean
}) {
  return (
    <View className={`flex-row items-start gap-2 ${was ? 'opacity-75' : ''}`}>
      <View
        className={`mt-1.5 size-2 rounded-full ${side === undefined ? 'bg-border' : SPORT_FILLS[side.sport]}`}
      />
      <NativeText
        className={`flex-1 font-sans text-md ${was ? 'text-muted line-through' : 'font-semibold text-foreground'}`}
      >
        {side === undefined ? 'Rest' : sideLine(side, names)}
      </NativeText>
    </View>
  )
}

/**
 * One row per changed day: the weekday and date in a column, then what was,
 * struck through and dimmed, above what it becomes, each with its Sport's
 * dot. A day with nothing planned reads as Rest. On a Proposal's screen each
 * row also says why, with a strength Workout's new exercises.
 */
export function ChangeRows({
  changes,
  detailed = false,
}: {
  readonly changes: readonly ProposalChange[]
  /** Why each change and its exercises, as the Proposal's screen shows them; the card names the exercises in the line. */
  readonly detailed?: boolean
}) {
  const { fontScale } = useWindowDimensions()
  const width = DAY_WIDTH * Math.max(fontScale, 1)
  return (
    // At the accessibility text sizes the day goes above its lines, so neither is squeezed.
    <Stacking>
      {(stacked) => (
        <View>
          {changes.map((change) => {
            const at = dateOf(change.date)
            const below = detailed
              ? [
                  ...(change.after?.exercises ?? []).map((line, index) => ({
                    key: `exercise-${index}-${line}`,
                    line,
                    exercise: true,
                  })),
                  ...change.why.map((line) => ({
                    key: line,
                    line,
                    exercise: false,
                  })),
                ]
              : []
            return (
              <View
                key={change.key}
                testID={detailed ? 'proposal-change' : undefined}
                className="gap-1 border-t border-border py-2"
              >
                <View
                  accessible
                  accessibilityLabel={spokenChange(change)}
                  className={stacked ? 'gap-1' : 'flex-row gap-2.5'}
                >
                  <View
                    className={stacked ? 'flex-row gap-1.5' : ''}
                    style={stacked ? undefined : { width }}
                  >
                    <NativeText className="font-sans text-md font-semibold text-foreground">
                      {formatWeekday(at).slice(0, 3)}
                    </NativeText>
                    <NativeText
                      className={`font-sans text-xs text-muted ${stacked ? 'self-center' : ''}`}
                    >
                      {String(at.getDate())}
                    </NativeText>
                  </View>
                  <View className="flex-1 gap-0.5">
                    <SideLine side={change.before} was names={!detailed} />
                    <SideLine
                      side={change.after}
                      was={false}
                      names={!detailed}
                    />
                  </View>
                </View>
                {below.length === 0 ? null : (
                  <View
                    className="gap-0.5"
                    style={stacked ? undefined : { paddingLeft: width + 10 }}
                  >
                    {below.map(({ key, line, exercise }) => (
                      <Text
                        key={key}
                        testID={exercise ? 'proposal-exercise' : undefined}
                        variant="caption"
                      >
                        {exercise ? keepTogether(line) : line}
                      </Text>
                    ))}
                  </View>
                )}
              </View>
            )
          })}
        </View>
      )}
    </Stacking>
  )
}

function LoadBar({
  label,
  load,
  most,
  after,
  stacked,
}: {
  readonly label: string
  readonly load: number
  readonly most: number
  readonly after: boolean
  readonly stacked: boolean
}) {
  const bar = (
    <View className="h-2.5 flex-1 justify-center">
      <View
        className={`h-2.5 rounded-full ${after ? 'bg-foreground' : 'bg-band'}`}
        style={{ width: `${(100 * load) / most}%` }}
      />
    </View>
  )
  const words = after ? 'text-foreground' : 'text-muted'
  const name = (
    <NativeText
      className={`font-sans text-xs ${words} ${stacked ? 'flex-1' : 'w-10'}`}
    >
      {label}
    </NativeText>
  )
  const number = (
    <NativeText
      className={`text-right font-sans text-xs tabular-nums ${words} ${after ? 'font-semibold' : ''} ${stacked ? '' : 'w-8'}`}
    >
      {String(load)}
    </NativeText>
  )
  if (stacked)
    return (
      <View className="gap-1">
        <View className="flex-row gap-2">
          {name}
          {number}
        </View>
        <View className="flex-row">{bar}</View>
      </View>
    )
  return (
    <View className="flex-row items-center gap-2">
      {name}
      {bar}
      {number}
    </View>
  )
}

/**
 * Each changed Week's planned Training Load as two bars, before and after,
 * on one scale for every Week, with its time before and after beside its name.
 */
export function WeekLoads({
  weeks,
}: {
  readonly weeks: readonly ProposalWeek[]
}) {
  if (weeks.length === 0) return null
  const most = Math.max(
    ...weeks.flatMap(({ load }) => [load.before, load.after]),
    1
  )
  return (
    <View testID="proposal-loads" className="gap-2.5">
      <NativeText className="font-sans text-xs text-muted">
        Planned Training Load
      </NativeText>
      {/* At the accessibility text sizes each bar's name and number go above it, so the bar keeps its width. */}
      <Stacking>
        {(stacked) => (
          <View className="gap-2.5">
            {weeks.map((week) => (
              <View
                key={week.label}
                accessible
                accessibilityLabel={spokenWeek(week)}
                className="gap-1"
              >
                <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
                  <Text variant="label">{week.label}</Text>
                  <NativeText className="font-sans text-xs text-muted tabular-nums">
                    {keepTogether(`${week.time.before} → ${week.time.after}`)}
                  </NativeText>
                </View>
                <LoadBar
                  label="Before"
                  load={week.load.before}
                  most={most}
                  after={false}
                  stacked={stacked}
                />
                <LoadBar
                  label="After"
                  load={week.load.after}
                  most={most}
                  after
                  stacked={stacked}
                />
              </View>
            ))}
          </View>
        )}
      </Stacking>
    </View>
  )
}
