import type { ZoneKind } from '@repo/contracts'
import { View } from 'react-native'

import { Legend } from '@/charts/legend'
import { Icon } from '@/ui/icon'
import { Text } from '@/ui/text'

import {
  CARD_WEEKS,
  describeShare,
  describeWeek,
  type EasyShare,
  type EasyWeek,
  easyTooHard,
  type Split,
  ZONE_KINDS,
} from './easy-and-hard'

// The zone scale's low, middle and high steps, which darken in light and lighten in dark alike.
const FILLS: Record<ZoneKind, string> = {
  easy: 'bg-zone-2',
  steady: 'bg-zone-4',
  hard: 'bg-zone-6',
}

const LABELS: Record<ZoneKind, string> = {
  easy: 'Easy',
  steady: 'Steady',
  hard: 'Hard',
}

/** The last four weeks' easy share, with what it means against the plan. */
export function EasyShareCard({ share }: { readonly share: EasyShare }) {
  const meaning = describeShare(share)
  const done = Math.round(share.done)
  return (
    <View
      testID="easy-share"
      accessible
      accessibilityLabel={`Last ${CARD_WEEKS} weeks: ${done}% easy. ${meaning}`}
      className="gap-1 rounded-2xl bg-surface p-4"
    >
      <Text variant="label" tone="muted">
        {`Last ${CARD_WEEKS} weeks`}
      </Text>
      <Text variant="title" className="tabular-nums">
        {`${done}% easy`}
      </Text>
      <Text>{meaning}</Text>
    </View>
  )
}

/** A week's split as one bar, with a mark where the plan's easy share ends. */
function SplitBar({
  shares,
  planned,
}: {
  readonly shares: Split | undefined
  readonly planned: number | undefined
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="py-1"
    >
      <View className="h-3 flex-row gap-0.5 overflow-hidden rounded-full bg-surface">
        {shares === undefined
          ? null
          : ZONE_KINDS.filter((kind) => shares[kind] > 0).map((kind) => (
              <View
                key={kind}
                className={`h-3 ${FILLS[kind]}`}
                style={{ flex: shares[kind] }}
              />
            ))}
      </View>
      {planned === undefined ? null : (
        <View
          className="absolute top-0 bottom-0 w-0.5 rounded-full bg-foreground"
          style={{ left: `${planned}%` }}
        />
      )}
    </View>
  )
}

function WeekRow({
  week,
  today,
  last,
}: {
  readonly week: EasyWeek
  readonly today: Date
  readonly last: boolean
}) {
  const { when, shares, planned, detail, label } = describeWeek(week, today)
  const note = easyTooHard(week)
  return (
    <View
      accessible
      accessibilityLabel={note ? `${label}. Easy too hard` : label}
      className={`gap-1.5 py-3 ${last ? '' : 'border-b border-border'}`}
    >
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-3">
        <Text className="font-semibold">{when}</Text>
        {shares === undefined ? null : (
          <Text className="tabular-nums">{`${shares.easy}% easy`}</Text>
        )}
      </View>
      <SplitBar shares={shares} planned={planned} />
      <Text variant="caption" className="tabular-nums">
        {detail}
      </Text>
      {note ? (
        <View testID="easy-too-hard" className="flex-row items-start gap-1.5">
          <Icon
            name="caution"
            size={16}
            line="caption"
            colorClassName="accent-caution"
          />
          <Text variant="caption" tone="caution" className="flex-1">
            Easy too hard
          </Text>
        </View>
      ) : null}
    </View>
  )
}

/** A bar for each of the last six weeks, newest first, split into easy, steady and hard. */
export function EasyWeeks({
  weeks,
  today,
}: {
  readonly weeks: readonly EasyWeek[]
  readonly today: Date
}) {
  // Newest first, read from the end, as Hermes has no toReversed.
  const newest = weeks.map((_, at) => weeks[weeks.length - 1 - at] ?? _)
  return (
    <View testID="easy-weeks" className="gap-2">
      <Text variant="heading">Each week</Text>
      <Text>
        {weeks.some(({ planned }) => planned.easy > 0)
          ? "Time in each zone, by heart rate, or by pace or power when there is no heart rate. The line marks the plan's easy share."
          : 'Time in each zone, by heart rate, or by pace or power when there is no heart rate.'}
      </Text>
      <Legend
        items={ZONE_KINDS.map((kind) => ({
          label: LABELS[kind],
          color: FILLS[kind],
          mark: 'square',
        }))}
      />
      <View>
        {newest.map((week, at) => (
          <WeekRow
            key={week.start.getTime()}
            week={week}
            today={today}
            last={at === newest.length - 1}
          />
        ))}
      </View>
    </View>
  )
}
