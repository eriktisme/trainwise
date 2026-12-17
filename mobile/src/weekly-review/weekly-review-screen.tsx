import { useLocalSearchParams } from 'expo-router'
import { View } from 'react-native'

import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { updateState } from '@/db/schema'
import { updateNow } from '@/update/background'
import { screenState } from '@/update/screen-state'
import { Button } from '@/ui/button'
import { Placeholder, PlaceholderBlock } from '@/ui/placeholder'
import { Screen } from '@/ui/screen'
import { EmptyState, ErrorState } from '@/ui/states'
import { Waiting } from '@/ui/waiting'

import { markWeeklyReviewOpened } from './rows'
import {
  reviewProposal,
  useWeeklyReview,
  waitingOf,
  WeeklyReviewContent,
} from './weekly-review'

const TITLE = 'Weekly Review'
const UPDATE_TABLES = [updateState]
const readUpdate = (db: Database) => db.select().from(updateState).get()

function ReviewPlaceholder() {
  return (
    <Placeholder label="Bringing in your Weekly Review">
      <View className="gap-6">
        <View className="gap-2">
          <PlaceholderBlock className="h-4 w-32" />
          <PlaceholderBlock className="h-8 w-56" />
          <PlaceholderBlock className="h-10 w-full" />
        </View>
        <PlaceholderBlock className="h-14 w-full" />
        <PlaceholderBlock className="h-48 w-full" />
      </View>
    </Placeholder>
  )
}

/**
 * The Weekly Review, read from the phone so it opens offline, with its one
 * filled button, Review the change, below the scrolling content while a
 * Proposal for this week waits.
 */
export function WeeklyReviewScreen() {
  // Opened from Waiting for you, or from Monday's Notification over Home.
  const { from } = useLocalSearchParams<{ from?: string }>()
  const db = useDatabase()
  const shown = useWeeklyReview()
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)

  if (shown === undefined) {
    const state = screenState(false, update)
    const retry = () => void updateNow(db)
    return (
      <Screen title={TITLE} back={from ?? 'Home'}>
        {state === 'offline' ? (
          <ErrorState
            title="No signal yet"
            message="TrainWise needs signal once to bring in your Weekly Review. After that it opens on this phone with no signal."
            onRetry={retry}
          />
        ) : state === 'failed' ? (
          <ErrorState
            title="Your Weekly Review did not come in"
            message="TrainWise could not reach its server. Trying again usually works."
            onRetry={retry}
          />
        ) : (
          <Waiting
            waiting={state === 'loading'}
            placeholder={<ReviewPlaceholder />}
            longer="Bringing in your Weekly Review is taking longer than usual. It shows here once it arrives."
          >
            <EmptyState
              title="No Weekly Review yet"
              message="Each Monday morning, once last week is judged, TrainWise looks back on it and ahead to this one, here."
            />
          </Waiting>
        )}
      </Screen>
    )
  }

  // Drawn means opened, from Home, the Notification or a link alike, so Home stops offering it.
  const opened = (node: unknown) => {
    if (node !== null) markWeeklyReviewOpened(db, shown.id, new Date())
  }
  const waiting = waitingOf(shown.proposals)
  const more = shown.proposals.filter(({ answer }) => answer === null).length
  return (
    <Screen
      title={TITLE}
      back={from ?? 'Home'}
      footer={
        waiting === undefined ? undefined : (
          <Button
            testID="weekly-review-open-proposal"
            label={more > 1 ? 'Review the first change' : 'Review the change'}
            onPress={() => reviewProposal(waiting.id)}
          />
        )
      }
    >
      <View ref={opened}>
        <WeeklyReviewContent
          shown={shown}
          offline={update?.failure === 'offline'}
        />
      </View>
    </Screen>
  )
}
