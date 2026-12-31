import { router, useLocalSearchParams } from 'expo-router'
import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import {
  useThresholdAnswers,
  useThresholdProposalViews,
  ZoneChangeRow,
} from '@/thresholds/proposal-card'
import type { EvidenceLine } from '@/thresholds/proposal-view'
import { updateNow } from '@/update/background'
import { screenState } from '@/update/screen-state'
import { UpdateFailed } from '@/update/update-failed'
import { Button } from '@/ui/button'
import { Stacking } from '@/ui/stacking'
import { Placeholder, PlaceholderBlock } from '@/ui/placeholder'
import { Screen } from '@/ui/screen'
import { EmptyState, ErrorState } from '@/ui/states'
import { Text } from '@/ui/text'
import { Waiting } from '@/ui/waiting'
import { UPDATE_TABLES, readUpdate } from '@/update/state'

/**
 * A Threshold Proposal with the Activities that show it, each Zone before
 * and after, and the Workouts it sets, read from the phone so it opens offline.
 */
export default function ThresholdProposalScreen() {
  const { id, from, answered } = useLocalSearchParams<{
    id: string
    /** The screen it was opened from, such as Home, for the link back. */
    from?: string
    /** Set as the Athlete answers here, so the screen shows no "no longer waiting" while it closes. */
    answered?: 'here'
  }>()
  const back = from ?? 'Home'
  const backTo =
    from === 'Plan'
      ? '/plan'
      : from === 'Your profile'
        ? '/profile'
        : from === 'Waiting for you'
          ? '/waiting'
          : '/'
  const db = useDatabase()
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const proposal = useThresholdProposalViews().find((each) => each.id === id)
  const { approve, decline, oneStepLeft } = useThresholdAnswers()
  const answeredHere = answered === 'here'

  if (answeredHere && proposal === undefined)
    return (
      <Screen title="A new threshold" back={back} backTo={backTo}>
        {null}
      </Screen>
    )
  if (proposal === undefined || (proposal.answer !== null && !answeredHere)) {
    const state = screenState(false, update)
    const retry = () => void updateNow(db)
    return (
      <Screen title="A new threshold" back={back} backTo={backTo}>
        {state === 'offline' ? (
          <ErrorState
            title="No signal yet"
            message="TrainWise needs signal once to bring this in. After that it stays on this phone."
            onRetry={retry}
          />
        ) : state === 'failed' ? (
          <UpdateFailed title="This did not come in" onRetry={retry} />
        ) : (
          <Waiting
            waiting={state === 'loading'}
            placeholder={<ThresholdPlaceholder />}
            longer="Bringing this in is taking longer than usual. It shows here once it arrives."
          >
            <EmptyState
              title="This threshold is no longer waiting"
              message="It was answered, newer activities changed it, or Intervals.icu already has a new threshold. Your profile shows it as it is now."
              action={{
                label: 'Open your profile',
                onPress: () => router.replace('/profile'),
              }}
            />
          </Waiting>
        )}
      </Screen>
    )
  }

  const leave = () => {
    if (router.canGoBack()) router.back()
    else router.replace(backTo)
  }

  return (
    <Screen
      title={proposal.title}
      eyebrow={proposal.forWhom}
      back={back}
      backTo={backTo}
      footer={
        <>
          <Button
            testID="approve-threshold-proposal-screen"
            label="Accept"
            onPress={() => {
              const sent = approve(proposal.id)
              // Nothing sent, so the way to subscribe opened over this screen.
              if (sent === undefined) return undefined
              router.setParams({ answered: 'here' })
              // The step at Intervals.icu takes this screen's place, over the one it came from.
              if (oneStepLeft)
                router.replace(`/threshold-approved/${proposal.id}`)
              else leave()
              return sent
            }}
          />
          <Button
            testID="decline-threshold-proposal-screen"
            variant="outline"
            label="Decline"
            onPress={() => {
              router.setParams({ answered: 'here' })
              const sent = decline(proposal.id)
              leave()
              return sent
            }}
          />
        </>
      }
    >
      <Text
        testID="threshold-proposal-summary"
        accessibilityLabel={`${proposal.spoken}.`}
        className="-mt-2 tabular-nums"
      >
        {proposal.label},{' '}
        {proposal.was === undefined ? '' : `${proposal.was} → `}
        {proposal.now}.{' '}
        {oneStepLeft
          ? 'TrainWise follows your threshold in Intervals.icu, so you accept it here and then set it there.'
          : 'Nothing changes until you accept it.'}
      </Text>
      <View className="gap-3">
        <Text variant="heading">Why</Text>
        <Text>{proposal.why}</Text>
        <View accessibilityRole="list">
          {proposal.evidence.map((line) => (
            <Evidence key={line.key} line={line} mark={proposal.currentShare} />
          ))}
        </View>
        {proposal.was === undefined ? null : (
          <Text variant="caption">
            The mark is your threshold now, {proposal.was}.
          </Text>
        )}
      </View>
      {proposal.zones.length === 0 ? null : (
        <View className="gap-1">
          <Text variant="heading" className="pb-2">
            What changes
          </Text>
          <View
            accessibilityRole="list"
            accessibilityLabel={proposal.zonesTitle}
          >
            <View className="flex-row gap-2.5 pb-1">
              <Text variant="label" className="flex-1">
                {proposal.zonesTitle}
              </Text>
              {proposal.was === undefined ? null : (
                <>
                  <Text variant="caption" className="w-20 text-right">
                    Now
                  </Text>
                  <Text variant="caption" className="w-20 text-right">
                    After
                  </Text>
                </>
              )}
            </View>
            {proposal.zones.map((zone, index) => (
              <ZoneChangeRow
                key={zone.key}
                zone={zone}
                last={index === proposal.zones.length - 1}
              />
            ))}
          </View>
          <Text variant="caption" className="pt-1">
            {proposal.zonesCaption}
          </Text>
        </View>
      )}
      <View className="gap-2">
        <Text variant="heading">Your plan</Text>
        {proposal.plan === undefined ? null : <Text>{proposal.plan}</Text>}
        <Text>
          Once your new threshold reaches TrainWise, it redrafts your plan and
          you accept it.
        </Text>
      </View>
    </Screen>
  )
}

function Evidence({
  line,
  mark,
}: {
  readonly line: EvidenceLine
  /** Undefined with no Threshold to compare with, when a bar would say nothing. */
  readonly mark: number | undefined
}) {
  return (
    // At the accessibility sizes the name, value and day each take a line, so none breaks mid-word.
    <Stacking>
      {(stacked) => (
        <View
          testID="threshold-evidence"
          accessible
          accessibilityLabel={line.spoken}
          className="gap-1.5 border-b border-border py-2.5"
        >
          <View className={stacked ? 'gap-1' : 'flex-row items-baseline gap-2'}>
            <Text className={`font-medium ${stacked ? '' : 'flex-1'}`}>
              {line.title}
            </Text>
            <Text className="font-semibold tabular-nums">{line.value}</Text>
          </View>
          {stacked && line.day !== '' ? (
            <Text variant="caption">{line.day}</Text>
          ) : null}
          <View className="flex-row items-center gap-2">
            {stacked || line.day === '' ? null : (
              <Text variant="caption" className="w-20">
                {line.day}
              </Text>
            )}
            {mark === undefined ? null : (
              <View className="h-2 flex-1 justify-center rounded-full bg-border">
                <View
                  className="h-2 rounded-full bg-foreground"
                  style={{ width: `${Math.round(line.share * 100)}%` }}
                />
                <View
                  className="absolute h-3.5 w-0.5 bg-muted"
                  style={{ left: `${Math.round(mark * 100)}%` }}
                />
              </View>
            )}
          </View>
        </View>
      )}
    </Stacking>
  )
}

function ThresholdPlaceholder() {
  return (
    <Placeholder label="Bringing this in">
      <View className="gap-3">
        <PlaceholderBlock className="h-4 w-48" />
        <PlaceholderBlock className="h-36 w-full" />
        <PlaceholderBlock className="h-56 w-full" />
      </View>
    </Placeholder>
  )
}
