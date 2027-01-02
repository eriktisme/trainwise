import { router, useLocalSearchParams } from 'expo-router'
import { startTransition, useActionState, useRef } from 'react'
import { type HostInstance, View } from 'react-native'

import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { useToday } from '@/format/today'
import { dayOf } from '@/plan/days'
import { raceRecapView } from '@/race-recap/recap'
import {
  NextCard,
  RaceResult,
  RecapFooter,
  RecoveryCard,
  ShareButton,
} from '@/race-recap/recap-view'
import { RACE_TABLES, readRaceInputs } from '@/race-recap/rows'
import { shareCardOf } from '@/race-recap/share'
import { ShareCard, shareCard } from '@/race-recap/share-card'
import { updateNow } from '@/update/background'
import { LastUpdatedLine } from '@/update/last-updated-line'
import { screenState } from '@/update/screen-state'
import { UpdateFailed } from '@/update/update-failed'
import { Screen } from '@/ui/screen'
import { Placeholder, PlaceholderBlock } from '@/ui/placeholder'
import { Waiting } from '@/ui/waiting'
import { EmptyState } from '@/ui/states'
import { UPDATE_TABLES, readUpdate } from '@/update/state'

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'))

/**
 * How a raced Goal Event went, read from the phone so it opens offline: the
 * time against its Forecast and Targets, what the Forecast takes from it,
 * and the one next step, recovery or the next Goal Event. Opened from Home
 * and from the Goal Event's Forecast.
 */
export default function RaceScreen() {
  const { id, from } = useLocalSearchParams<{
    id: string
    /** The screen this one was opened from, named in the link back. */
    from?: string
  }>()
  const db = useDatabase()
  const today = dayOf(useToday())
  const inputs = useLiveQuery(readRaceInputs, RACE_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const card = useRef<HostInstance>(null)
  // The recovery Proposal and the question of what is next come with later Updates than the race, so a pull fetches them without leaving.
  const [, refresh, refreshing] = useActionState(async () => {
    await updateNow(db)
  }, undefined)
  const pull = { onRefresh: () => startTransition(refresh), refreshing }
  const back = from ?? 'Home'
  const view = raceRecapView(inputs, id, today)
  const race = inputs.races.find(({ goalEventId }) => goalEventId === id)
  const event = inputs.goalEvents.find((each) => each.id === id)

  if (view === undefined || race === undefined || event === undefined) {
    // A race arrives with the Update after the watch syncs it, so with a whole Update in this one simply has none yet.
    const state = screenState(false, update)
    return (
      <Screen title="Your race" back={back} refresh={pull}>
        <View testID="race-none">
          <Waiting
            waiting={state === 'loading'}
            placeholder={
              <Placeholder label="Bringing in your race">
                <View className="gap-4">
                  <PlaceholderBlock className="h-40 w-full" />
                  <PlaceholderBlock className="h-4 w-60" />
                  <PlaceholderBlock className="h-24 w-full" />
                </View>
              </Placeholder>
            }
            longer="Bringing in your race is taking longer than usual. It shows here once it arrives."
          >
            {state === 'failed' ? (
              <UpdateFailed
                title="Your race did not come in"
                onRetry={() => void updateNow(db)}
              />
            ) : (
              <EmptyState
                title="No result yet"
                message={
                  state === 'offline'
                    ? 'Your race shows here once you have signal and your watch has synced it.'
                    : 'Your race shows here once your watch has synced it and TrainWise has matched it to this goal event.'
                }
                action={{ label: `Back to ${back}`, onPress: leave }}
              />
            )}
          </Waiting>
        </View>
      </Screen>
    )
  }

  const fields = shareCardOf(race, event)
  return (
    <>
      <Screen
        title="Your race"
        back={back}
        refresh={pull}
        action={
          <ShareButton onPress={() => shareCard(card.current, event.name)} />
        }
        footer={
          view.next !== undefined || view.recovery?.waiting === true ? (
            <RecapFooter view={view} />
          ) : undefined
        }
      >
        <View testID="race-recap" className="gap-6">
          <LastUpdatedLine />
          <RaceResult view={view} />
          {view.next !== undefined ? (
            <NextCard />
          ) : view.recovery === undefined ? null : (
            <RecoveryCard recovery={view.recovery} />
          )}
        </View>
      </Screen>
      {/* Drawn beside the screen, out of sight, for the image only, so VoiceOver never reaches it. */}
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        className="absolute top-0 left-full"
      >
        <ShareCard fields={fields} ref={card} />
      </View>
    </>
  )
}
