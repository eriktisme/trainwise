import type { Interruption, PlannedPhase } from '@repo/contracts'
import { router } from 'expo-router'
import { Pressable, Text as NativeText, View } from 'react-native'

import { Icon } from '@/ui/icon'
import { Text } from '@/ui/text'

import {
  type GoalEventFacts,
  milestones,
  type SeasonEntry,
  seasonEntries,
} from './season'

const RAILS = {
  here: 'bg-accent',
  phase: 'bg-border',
  'time-off': 'bg-muted',
  'goal-event': 'bg-foreground',
} as const

function Legend() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="flex-row flex-wrap gap-x-4 gap-y-1"
    >
      {(
        [
          ['bg-run', 'Run share'],
          ['bg-ride', 'Ride share'],
        ] as const
      ).map(([fill, label]) => (
        <View key={label} className="flex-row items-center gap-1.5">
          <View className={`size-2.5 rounded-sm ${fill}`} />
          <NativeText className="font-sans text-xs text-muted">
            {label}
          </NativeText>
        </View>
      ))}
    </View>
  )
}

function Entry({ entry }: { readonly entry: SeasonEntry }) {
  const here = entry.kind === 'phase' ? entry.here : undefined
  const rail = here === undefined ? RAILS[entry.kind] : RAILS.here
  const share = entry.kind === 'phase' ? entry.share : undefined
  const facts =
    entry.kind === 'phase'
      ? [
          share === undefined
            ? undefined
            : `Run ${share.run}% · Ride ${share.ride}%`,
          entry.hours,
        ]
          .filter((part) => part !== undefined && part !== '')
          .join(' · ')
      : ''
  const spoken = [
    entry.name,
    entry.dates,
    entry.purpose,
    facts,
    here === undefined ? '' : `You are here, week ${here.week} of ${here.of}`,
  ]
    .filter((part) => part !== '')
    .join('. ')
  const body = (
    <>
      <View className={`w-1 rounded-full ${rail}`} />
      <View className="flex-1 gap-1 border-b border-border py-2.5">
        <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
          <Text
            className={
              here !== undefined || entry.kind === 'goal-event'
                ? 'font-bold'
                : 'font-semibold'
            }
          >
            {entry.name}
          </Text>
          <Text variant="caption">{entry.dates}</Text>
        </View>
        {entry.purpose === '' ? null : (
          <Text variant="caption">{entry.purpose}</Text>
        )}
        {share === undefined ? null : (
          <View className="h-1.5 flex-row gap-0.5 overflow-hidden rounded-full">
            <View className="bg-run" style={{ flex: share.run }} />
            <View className="bg-ride" style={{ flex: share.ride }} />
          </View>
        )}
        {facts === '' ? null : <Text variant="caption">{facts}</Text>}
        {entry.kind === 'phase' ? (
          <WeekTicks minutes={entry.weekMinutes} here={here?.week} />
        ) : null}
        {here === undefined ? null : (
          <View className="self-start rounded-full bg-accent px-2 py-0.5">
            <NativeText className="font-sans text-xs font-semibold text-accent-foreground">
              {`You are here · week ${here.week} of ${here.of}`}
            </NativeText>
          </View>
        )}
      </View>
    </>
  )
  if (entry.kind !== 'phase')
    return (
      <View
        testID={`season-${entry.kind}`}
        accessible
        accessibilityLabel={spoken}
        className="flex-row gap-3"
      >
        {body}
      </View>
    )
  return (
    <Pressable
      testID="season-phase"
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint="Shows its weeks"
      onPress={() => router.push(`/phase/${entry.index}`)}
      className="flex-row gap-3 active:opacity-70"
    >
      {body}
    </Pressable>
  )
}

const TICK_HEIGHT = 20

/** A small bar for each Week of a Phase, so its line shows how it builds and that it opens into its weeks. */
function WeekTicks({
  minutes,
  here,
}: {
  readonly minutes: readonly {
    readonly startsOn: string
    readonly minutes: number
  }[]
  /** The Week today is in, counted from 1. */
  readonly here: number | undefined
}) {
  const most = Math.max(1, ...minutes.map((each) => each.minutes))
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="flex-row items-end gap-2"
    >
      <View
        className="flex-1 flex-row items-end gap-0.5"
        style={{ height: TICK_HEIGHT }}
      >
        {minutes.map((each, at) => (
          <View
            key={each.startsOn}
            className={`max-w-4 flex-1 rounded-sm ${here === undefined ? 'bg-muted' : at + 1 === here ? 'bg-accent' : at + 1 < here ? 'bg-band' : 'bg-muted'}`}
            style={{ height: Math.max(3, (TICK_HEIGHT * each.minutes) / most) }}
          />
        ))}
      </View>
      <Icon name="forward" size={16} colorClassName="accent-muted" />
    </View>
  )
}

/** The whole season, phase by phase, with time off and Goal Events where they fall, and the milestones ahead. */
export function SeasonView({
  phases,
  goalEvents,
  timeOff,
  today,
}: {
  readonly phases: readonly PlannedPhase[]
  readonly goalEvents: readonly GoalEventFacts[]
  readonly timeOff: readonly Interruption[]
  readonly today: string
}) {
  const entries = seasonEntries({ phases, goalEvents, timeOff, today })
  const ahead = milestones(phases, today)
  return (
    <View testID="plan-season" className="gap-4">
      <Legend />
      <View>
        {entries.map((entry) => (
          <Entry key={entry.key} entry={entry} />
        ))}
      </View>
      {ahead.length === 0 ? null : (
        <View testID="milestones" className="gap-1.5">
          <Text variant="heading">Milestones</Text>
          {ahead.map((milestone) => (
            <View
              key={milestone.key}
              accessible
              accessibilityLabel={`${milestone.title}, ${milestone.day}`}
              className="min-h-6 flex-row flex-wrap justify-between gap-x-2"
            >
              <Text>{milestone.title}</Text>
              <Text variant="caption">{milestone.day}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}
