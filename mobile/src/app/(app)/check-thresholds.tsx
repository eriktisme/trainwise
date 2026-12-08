import { router } from 'expo-router'
import { ScrollView, useWindowDimensions, View } from 'react-native'

import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { ImportNotice } from '@/providers/import-notice'
import { useIntervals } from '@/providers/intervals'
import { openIntervalsSettings } from '@/providers/intervals-settings'
import { thresholdsToCheck } from '@/thresholds/describe'
import { copiedSince } from '@/thresholds/fresh'
import { readThresholds, THRESHOLD_TABLES } from '@/thresholds/read'
import { useUpdatesUntil } from '@/update/keep-updating'
import { Button } from '@/ui/button'
import { ListRow } from '@/ui/list-row'
import { EmptyState, ErrorState, LoadingState } from '@/ui/states'
import { StepProgress } from '@/ui/step-progress'
import { stacks } from '@/ui/layout'
import { Text } from '@/ui/text'

// One per connection, so the wait is kept across renders.
const arrivals = new Map<string, (db: Database) => boolean>()
const arrivedSince = (connectedAt: string | undefined) => {
  const key = connectedAt ?? ''
  const known = arrivals.get(key)
  if (known !== undefined) return known
  const arrived = (db: Database) => copiedSince(readThresholds(db), connectedAt)
  arrivals.set(key, arrived)
  return arrived
}

/**
 * The second step of setup, shown once, right after connecting:
 * the Thresholds Intervals.icu holds, for the Athlete to check while their
 * history arrives, since every Zone is set from them.
 */
export default function CheckThresholdsScreen() {
  const { state } = useIntervals()
  const connectedAt =
    state.status === 'connected' ? state.connectedAt : undefined
  const stored = useLiveQuery(readThresholds, THRESHOLD_TABLES)
  // Copied a few seconds after connecting, by the jobs Worker; any from before a reconnect are not the ones to check.
  const thresholds = copiedSince(stored, connectedAt) ? stored : undefined
  const wait = useUpdatesUntil(
    `thresholds since ${connectedAt ?? ''}`,
    arrivedSince(connectedAt)
  )
  const lines =
    thresholds === undefined ? [] : thresholdsToCheck(thresholds.sports)
  // At the accessibility sizes a pinned button would leave the list no room, so it scrolls with it.
  const pinned = !stacks(useWindowDimensions().fontScale)
  const done = (
    <Button
      testID="thresholds-look-right"
      // With no thresholds on screen there is nothing to confirm, only to move past.
      label={lines.length === 0 ? 'Carry on' : 'These look right'}
      onPress={() => router.replace('/setup-sports?then=availability')}
    />
  )

  return (
    <View
      testID="check-thresholds"
      className="flex-1 bg-background pt-safe pb-safe"
    >
      <ScrollView contentContainerClassName="gap-4 px-4 pt-5 pb-4">
        <StepProgress step={2} of={4} />
        <ImportNotice />
        <Text variant="title">Check your thresholds</Text>
        <Text variant="caption">
          These come from Intervals.icu. Every zone is set from them, so a wrong
          one makes each workout too easy or too hard.
        </Text>
        {thresholds === undefined && wait.state === 'gave up' ? (
          <ErrorState
            title="Could not bring in your thresholds yet"
            message="Intervals.icu has not answered TrainWise. Try again, or carry on and they arrive by tonight."
            onRetry={wait.retry}
          />
        ) : thresholds === undefined ? (
          <LoadingState label="Bringing in your thresholds from Intervals.icu" />
        ) : lines.length === 0 ? (
          <EmptyState
            title="No thresholds in Intervals.icu yet"
            message="Set your threshold pace, power and heart rate in Intervals.icu, and they appear here."
            action={{
              label: 'Open Intervals.icu',
              onPress: () => void openIntervalsSettings(),
            }}
          />
        ) : (
          <View
            accessibilityRole="list"
            accessibilityLabel="Thresholds"
            className="rounded-2xl border border-border px-3.5"
          >
            {lines.map((line, index) => (
              <ListRow
                key={line.key}
                testID={`threshold-${line.key}`}
                title={line.label}
                value={line.value}
                strong
                hint="Opens Intervals.icu, where you can change it"
                onPress={() => void openIntervalsSettings()}
                ends="elsewhere"
                last={index === lines.length - 1}
              />
            ))}
          </View>
        )}
        {lines.length === 0 ? null : (
          <Text variant="caption">
            Tap one to change it in Intervals.icu. TrainWise copies them from
            Intervals.icu each night.
          </Text>
        )}
        {pinned ? null : done}
      </ScrollView>
      {pinned ? <View className="px-4 pt-2 pb-4">{done}</View> : null}
    </View>
  )
}
