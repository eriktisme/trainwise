import { router } from 'expo-router'
import { Pressable, View } from 'react-native'

import { useLiveQuery } from '@/db/live-query'
import { goalEvents } from '@/db/schema'
import { readGoalEvents } from '@/goal-events/rows'
import { readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { Button } from '@/ui/button'
import { CheckList } from '@/ui/check-list'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { ListRow } from '@/ui/list-row'
import { SegmentedControl } from '@/ui/segmented-control'
import { Stat, StatGrid } from '@/ui/stat'
import { Text } from '@/ui/text'
import { ZoneChip } from '@/ui/zone-chip'

import { type Fuelling, NOT_ADVICE } from '@/fuelling/fuelling'
import type { PacingView } from './pacing'
import { homeRaceWeek, type PacingGate } from './race-week'
import { RACE_WEEK_TABLES, readRaceWeeks } from './rows'

const GOAL_EVENT_TABLES = [goalEvents]

/** Home's way in during a Race Week, from 7 days before the Goal Event to the day itself. */
export function HomeRaceWeek({ today }: { readonly today: string }) {
  const shown = homeRaceWeek(
    useLiveQuery(readRaceWeeks, RACE_WEEK_TABLES),
    {
      events: useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES),
      timeOff: useLiveQuery(readTimeOff, TIME_OFF_TABLES),
    },
    today
  )
  if (shown === undefined) return null
  const lead = `Race week · ${shown.countdown}`
  return (
    <Pressable
      testID="home-race-week"
      accessibilityRole="button"
      accessibilityLabel={`${shown.name}. ${lead}`}
      accessibilityHint="Opens your pacing plan, taper and fuelling checklist"
      onPress={() =>
        router.push({
          pathname: '/race-week',
          params: { id: shown.goalEventId },
        })
      }
      className="flex-row items-center gap-3 rounded-2xl border border-border p-4 active:opacity-70"
    >
      <View className="flex-1 gap-0.5">
        <Text variant="caption">{lead}</Text>
        <Text variant="heading" accessibilityRole="none">
          {shown.name}
        </Text>
        <Text variant="caption">Pacing plan, taper and fuelling checklist</Text>
      </View>
      <Icon name="forward" size={18} colorClassName="accent-muted" />
    </Pressable>
  )
}

/** A split or an hour's cap, read by VoiceOver as one line in order. */
function PacingTable({ table }: { readonly table: PacingView['table'] }) {
  if (table === undefined) return null
  return (
    <Stacking>
      {(stacked) => (
        <View testID="race-pacing-table">
          <Text variant="label" accessibilityRole="header" className="pb-2">
            {table.label}
          </Text>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="flex-row justify-between border-b border-border pb-1.5"
          >
            <Text variant="caption">{table.columns[0]}</Text>
            <Text variant="caption">{table.columns[1]}</Text>
          </View>
          {table.rows.map((row) => (
            <View
              key={row.key}
              accessible
              accessibilityLabel={row.spoken}
              className={`gap-x-3 gap-y-1 border-b border-border py-3 ${stacked ? '' : 'flex-row items-center'}`}
            >
              <Text className="flex-1 font-medium">{row.label}</Text>
              <Text className="font-semibold tabular-nums">{row.value}</Text>
              {row.zone === null ? null : (
                <ZoneChip shade={row.zone} badge={`Z${row.zone}`} />
              )}
            </View>
          ))}
        </View>
      )}
    </Stacking>
  )
}

function OnePacing({ view }: { readonly view: PacingView }) {
  return (
    <View testID="race-pacing" className="gap-3">
      {view.stats.length === 0 ? null : (
        <StatGrid columns={view.stats.length}>
          {view.stats.map((stat) => (
            <Stat key={stat.label} label={stat.label} value={stat.value} />
          ))}
        </StatGrid>
      )}
      {view.zone === undefined ? null : (
        <View
          accessible
          accessibilityLabel={view.zone.words}
          className="flex-row items-center gap-2"
        >
          <ZoneChip shade={view.zone.zone} badge={`Z${view.zone.zone}`} />
          <Text variant="caption" className="flex-1">
            {view.zone.words}
          </Text>
        </View>
      )}
      {view.notes.map((note) => (
        <Text key={note} variant="caption">
          {note}
        </Text>
      ))}
      <PacingTable table={view.table} />
    </View>
  )
}

/** The Pacing Plans, one Target at a time when there are two. */
export function RacePacing({
  views,
  shown,
  onShow,
}: {
  readonly views: readonly PacingView[]
  /** The tab of the Target on screen. */
  readonly shown: string | undefined
  readonly onShow: (tab: string) => void
}) {
  const view = views.find(({ tab }) => tab === shown) ?? views[0]
  if (view === undefined) return null
  return (
    <View className="gap-3">
      <Text variant="heading">Pacing plan</Text>
      {views.length < 2 ? null : (
        <SegmentedControl
          label="Target"
          options={views.map(({ tab }) => tab)}
          value={view.tab}
          onChange={onShow}
        />
      )}
      <OnePacing view={view} />
    </View>
  )
}

/**
 * Asked before any pacing shows when a Pain Report covers the day, or what
 * the Athlete answered when they do not race.
 */
export function RaceUnderPain({
  gate,
  told,
  urgent,
  advice,
  onRacing,
  onNotRacing,
  onOpenGoalEvent,
}: {
  readonly gate: Exclude<PacingGate, 'show'>
  /** What was reported, when and what it limits. */
  readonly told: string
  /** Said first and plainly, for pain that may need help now. */
  readonly urgent: string | undefined
  /** What to do before racing with this pain. */
  readonly advice: string
  readonly onRacing: () => void
  readonly onNotRacing: () => void
  readonly onOpenGoalEvent: () => void
}) {
  return (
    <View testID="race-pain" className="gap-3 rounded-2xl bg-caution-soft p-4">
      <View className="flex-row items-start gap-2">
        <Icon
          name="caution"
          size={16}
          line="label"
          colorClassName="accent-caution"
        />
        <Text variant="label" className="flex-1">
          {gate === 'ask' ? 'Are you still racing?' : 'You are not racing'}
        </Text>
      </View>
      {urgent === undefined ? null : (
        <Text className="font-semibold">{urgent}</Text>
      )}
      <Text>{told}</Text>
      {gate === 'ask' ? (
        <>
          <Text>{advice}</Text>
          {/* Equal weight, so nothing nudges the Athlete to race through pain. */}
          <Button
            testID="race-still-racing"
            variant="outline"
            label="I’m still racing"
            onPress={onRacing}
          />
          <Button
            testID="race-not-racing"
            variant="outline"
            label="Not racing this time"
            onPress={onNotRacing}
          />
          <Text variant="caption">
            Your pacing plan shows once you say you are racing, for your minimum
            target only.
          </Text>
        </>
      ) : (
        <>
          <Text>
            Change or remove the goal event, and TrainWise plans around it.
          </Text>
          <Button
            testID="race-open-goal-event"
            variant="outline"
            label="Open the goal event"
            onPress={onOpenGoalEvent}
          />
          <Button
            testID="race-racing-after-all"
            variant="plain"
            label="I’m racing after all"
            onPress={onRacing}
          />
        </>
      )}
    </View>
  )
}

export interface TaperRow {
  readonly id: string
  readonly title: string
  readonly detail: string
  readonly onPress: () => void
}

/** The Taper's Workouts left before the day, each opening its own screen. */
export function RaceTaper({ rows }: { readonly rows: readonly TaperRow[] }) {
  return (
    <View testID="race-taper" className="gap-1">
      <Text variant="heading">Taper left</Text>
      {rows.length === 0 ? (
        <Text variant="caption">
          Nothing left to train before the day. Rest, and keep your legs fresh.
        </Text>
      ) : (
        <View>
          {rows.map((row, at) => (
            <ListRow
              key={row.id}
              testID="race-taper-workout"
              title={row.title}
              detail={row.detail}
              onPress={row.onPress}
              last={at === rows.length - 1}
            />
          ))}
        </View>
      )}
    </View>
  )
}

/** The Fuelling Checklist, ticked on this phone and kept there. */
export function RaceFuelling({
  fuelling,
  onToggle,
}: {
  readonly fuelling: Fuelling
  readonly onToggle: (code: string, ticked: boolean) => void
}) {
  if (fuelling.groups.length === 0) return null
  return (
    <View testID="race-fuelling" className="gap-4">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
        <Text variant="heading">Fuelling checklist</Text>
        <Text testID="race-fuelling-progress" variant="caption">
          {fuelling.progress}
        </Text>
      </View>
      {fuelling.groups.map((group) => (
        <CheckList
          key={group.when}
          label={group.title}
          choices={group.items.map(({ code, text }) => ({
            value: code,
            title: text,
            testID: `race-fuel-${code}`,
          }))}
          values={group.items
            .filter(({ ticked }) => ticked)
            .map(({ code }) => code)}
          onToggle={(code) =>
            onToggle(
              code,
              !group.items.some((item) => item.code === code && item.ticked)
            )
          }
        />
      ))}
      <Text variant="caption">{NOT_ADVICE}</Text>
    </View>
  )
}
