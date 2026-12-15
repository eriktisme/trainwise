import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { OutlookIcon, SureChip } from '@/forecast/forecast-view'
import { Button } from '@/ui/button'
import { ForecastRange } from '@/ui/forecast-range'
import { Placeholder, PlaceholderBlock } from '@/ui/placeholder'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

import type { AnswerView, EventView, Said, WeekView } from './answer'

/** Why a what-if cannot be a Proposal, in place, never as an error: the answer itself still stands. */
export function NotProposal({ said }: { readonly said: Said }) {
  return (
    <View
      testID="what-if-not-proposal"
      accessible
      className="gap-1 rounded-2xl bg-surface p-4"
    >
      <Text className="font-semibold">{said.title}</Text>
      <Text>{said.message}</Text>
    </View>
  )
}

function Condition({
  rows,
}: {
  readonly rows: NonNullable<EventView['condition']>
}) {
  return (
    <View
      accessible
      accessibilityLabel={`On the morning of the race: ${rows
        .map(
          (row) =>
            `${row.name} ${row.before} on your plan, ${row.after} on the what-if`
        )
        .join('; ')}.`}
      className="gap-1"
    >
      <Text variant="label">On the morning of the race</Text>
      <View className="flex-row border-b border-border py-1">
        <View className="flex-1" />
        <Text variant="caption" className="w-20 text-right">
          Your plan
        </Text>
        <Text variant="label" className="w-20 text-right">
          What if
        </Text>
      </View>
      {rows.map((row, index) => (
        <View
          key={row.name}
          className={`flex-row py-1.5 ${index === rows.length - 1 ? '' : 'border-b border-border'}`}
        >
          <Text className="flex-1">{row.name}</Text>
          <Text tone="muted" className="w-20 text-right tabular-nums">
            {row.before}
          </Text>
          <Text className="w-20 text-right font-semibold tabular-nums">
            {row.after}
          </Text>
        </View>
      ))}
    </View>
  )
}

/** A Goal Event on both plans: one line when the what-if leaves it alone, otherwise the answer, both ranges on one axis, the Targets and Form. */
export function EventCompare({ event }: { readonly event: EventView }) {
  if (event.same)
    return (
      <View
        testID="what-if-event-same"
        accessible
        className="gap-0.5 border-b border-border pb-3"
      >
        <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
          <Text className="font-semibold">{event.name}</Text>
          <Text variant="caption">{event.when}</Text>
        </View>
        <Text>{event.verdict}</Text>
      </View>
    )
  return (
    <View testID="what-if-event" className="gap-3 border-b border-border pb-4">
      <View accessible className="gap-1">
        <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
          <Text className="font-semibold">{event.name}</Text>
          <Text variant="caption">{event.when}</Text>
        </View>
        <Text variant="heading" accessibilityRole="none">
          {event.verdict}
        </Text>
      </View>
      {event.range === undefined ? null : (
        // The two ranges in words above the chart, so neither rests on reading the bars.
        <View
          className="flex-row gap-3"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          {event.range.rows.map((row) => (
            <View key={row.label} className="flex-1 gap-0.5">
              <Text
                variant="caption"
                tone={row.strong ? 'foreground' : 'muted'}
                className={row.strong ? 'font-semibold' : ''}
              >
                {row.label}
              </Text>
              <Text
                tone={row.strong ? 'foreground' : 'muted'}
                className={`tabular-nums ${row.strong ? 'font-semibold' : ''}`}
              >
                {row.words}
              </Text>
            </View>
          ))}
        </View>
      )}
      {event.range === undefined ? null : (
        <ForecastRange
          testID="what-if-range"
          rows={event.range.rows}
          marks={event.range.marks}
          axis={event.range.axis}
          sport={event.sport}
          label={event.range.label}
        />
      )}
      {event.gaps.length === 0 ? null : (
        <View className="gap-1">
          {event.gaps.map((gap) => (
            <Text key={gap} variant="caption">
              {gap}
            </Text>
          ))}
        </View>
      )}
      <SureChip sure={event.sure} words={event.sureWords} />
      {event.targets.map((target) => (
        <View
          key={target.name}
          accessible
          accessibilityLabel={`${target.spoken}: ${target.words.replace('→', 'becomes').toLowerCase()}`}
          className="min-h-11 flex-row items-center gap-3 border-y border-border py-2.5"
        >
          <OutlookIcon outlook={target.outlook} />
          <Text className="flex-1 font-medium tabular-nums">{target.name}</Text>
          <Text className="font-semibold">{target.words}</Text>
        </View>
      ))}
      {event.condition === undefined ? null : (
        <Condition rows={event.condition} />
      )}
    </View>
  )
}

function LoadBar({
  week,
  side,
}: {
  readonly week: WeekView
  readonly side: 'before' | 'after'
}) {
  const most = Math.max(week.load.before, week.load.after, 1)
  const after = side === 'after'
  const tone = after ? 'foreground' : 'muted'
  const weight = after ? 'font-semibold' : ''
  return (
    <View className="gap-1">
      <View className="flex-row flex-wrap justify-between gap-x-3">
        <Text variant="caption" tone={tone} className={weight}>
          {after ? 'What if' : 'Your plan'}
        </Text>
        <Text
          variant="caption"
          tone={tone}
          className={`tabular-nums ${weight}`}
        >
          {`Load ${week.load[side]} · ${week.time[side]}`}
        </Text>
      </View>
      <View className="h-2.5 rounded-full bg-border">
        <View
          className={`h-2.5 rounded-full ${after ? 'bg-foreground' : 'bg-muted'}`}
          style={{ width: `${(100 * week.load[side]) / most}%` }}
        />
      </View>
    </View>
  )
}

function WeekRow({ week }: { readonly week: WeekView }) {
  return (
    <View
      testID="what-if-changed-week"
      className="gap-2 border-b border-border pb-3.5"
    >
      <View accessible accessibilityLabel={week.spoken} className="gap-2">
        <Text variant="label">{week.label}</Text>
        <LoadBar week={week} side="before" />
        <LoadBar week={week} side="after" />
      </View>
      {week.sports === undefined ? null : (
        <Text variant="caption" tone="foreground">
          {week.sports}
        </Text>
      )}
      {week.why.map((line) => (
        <Text key={line} variant="caption">
          {line}
        </Text>
      ))}
    </View>
  )
}

const flip = (open: boolean) => !open

/** The Weeks a what-if changes, the first one shown and the rest a tap away. */
export function ChangedWeeks({ answer }: { readonly answer: AnswerView }) {
  const [open, toggle] = useActionState(flip, false)
  const { weeks } = answer
  if (weeks.length === 0) return null
  const shown = open ? weeks : weeks.slice(0, 1)
  const more = weeks.length - 1
  return (
    <View className="gap-4">
      {/* At the accessibility text sizes the count goes under the heading, so neither is squeezed. */}
      <Stacking>
        {(stacked) => (
          <View
            className={`gap-x-2 ${stacked ? '' : 'flex-row flex-wrap items-baseline justify-between'}`}
          >
            <Text variant="heading">
              {weeks.length === 1
                ? '1 week changes'
                : `${weeks.length} weeks change`}
            </Text>
            <Text variant="caption">{`of ${answer.weeksAhead} ahead`}</Text>
          </View>
        )}
      </Stacking>
      {shown.map((week) => (
        <WeekRow key={week.startsOn} week={week} />
      ))}
      {more === 0 ? null : (
        <Button
          testID="what-if-more-weeks"
          variant="plain"
          label={
            open
              ? 'Show only the first week'
              : more === 1
                ? 'Show 1 more week'
                : `Show ${more} more weeks`
          }
          onPress={() => startTransition(toggle)}
        />
      )}
    </View>
  )
}

/** What the answer looks like while the server works it out, so the screen keeps its shape. */
export function AnswerPlaceholder() {
  return (
    <Placeholder label="Working out your what-if">
      <View className="gap-3">
        <PlaceholderBlock className="h-4 w-40" />
        <PlaceholderBlock className="h-14 w-full" />
        <PlaceholderBlock className="h-32 w-full" />
        <PlaceholderBlock className="h-4 w-32" />
        <PlaceholderBlock className="h-20 w-full" />
      </View>
    </Placeholder>
  )
}
