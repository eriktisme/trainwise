import { router, useLocalSearchParams } from 'expo-router'
import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { limiterFirst } from '@/progress/what-to-work-on'
import { RACED_TABLES, readRacedIds } from '@/race-recap/rows'
import { formatDate, formatLongDay } from '@/format/format'
import { describeForecast, thresholdsHeldBefore } from '@/forecast/describe'
import {
  ForecastChanged,
  ForecastHistory,
  ForecastReasons,
  ForecastSummary,
  ForecastTargets,
} from '@/forecast/forecast-view'
import { FORECAST_TABLES, readForecastStates } from '@/forecast/rows'
import { dayOf } from '@/goal-events/form'
import { GOAL_EVENT_TABLES, readGoalEvents } from '@/goal-events/rows'
import {
  PROPOSAL_TABLES,
  readWaitingProposals,
  waitingTestOf,
} from '@/plan/proposals'
import { useRacePain } from '@/race-week/race-pain'
import {
  readThresholdHistory,
  THRESHOLD_HISTORY_TABLES,
} from '@/thresholds/history'
import { dateOf } from '@/time-off/rules'
import { useToday } from '@/time-off/today'
import { updateNow } from '@/update/background'
import { LastUpdatedLine } from '@/update/last-updated-line'
import { screenState } from '@/update/screen-state'
import { UpdateFailed } from '@/update/update-failed'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { Screen } from '@/ui/screen'
import {
  Placeholder,
  PlaceholderBlock,
  PlaceholderRows,
} from '@/ui/placeholder'
import { Waiting } from '@/ui/waiting'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/text'
import { UPDATE_TABLES, readUpdate } from '@/update/state'

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'))

/**
 * A Goal Event's Forecast, read from the phone so it opens offline: the
 * range on the day, how sure TrainWise is, the Targets, what would help,
 * what holds it back, what it rests on and how it moved.
 */
export default function ForecastScreen() {
  const { id, from } = useLocalSearchParams<{
    id: string
    /** The screen this one was opened from, named in the link back. */
    from?: string
  }>()
  const db = useDatabase()
  const today = useToday()
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const forecasts = useLiveQuery(readForecastStates, FORECAST_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const underPain = useRacePain(id)
  const raced = useLiveQuery(readRacedIds, RACED_TABLES)
  const history = useLiveQuery(readThresholdHistory, THRESHOLD_HISTORY_TABLES)
  const waiting = useLiveQuery(readWaitingProposals, PROPOSAL_TABLES)
  // Opened by a link with nothing behind it, the way back is Home.
  const back = from ?? 'Home'

  const event = events.find((each) => each.id === id)
  if (event === undefined)
    return (
      <Screen title="Forecast" back={back}>
        <View testID="forecast-gone">
          <EmptyState
            title="This goal event is gone"
            message="It was removed, or TrainWise did not save it. The goal events list shows the ones you have."
            action={{ label: `Back to ${back}`, onPress: leave }}
          />
        </View>
      </Screen>
    )

  const race = raced.has(event.id) ? (
    <Button
      testID="open-race"
      label="Your race"
      hint="Your time against this forecast, and what comes next"
      onPress={() =>
        router.push({
          pathname: '/race/[id]',
          params: { id: event.id, from: 'Forecast' },
        })
      }
    />
  ) : null
  const change = (
    <Button
      testID="change-goal-event"
      variant="outline"
      label="Change goal event"
      onPress={() =>
        router.push({
          pathname: '/goal-event',
          params: { id: event.id, from: 'Forecast', opener: 'forecast' },
        })
      }
    />
  )
  const header = (
    <View className="gap-0.5">
      <Text variant="caption">{`${event.name} · ${formatDate(dayOf(event.date))}`}</Text>
      <LastUpdatedLine />
    </View>
  )

  // A passed Goal Event's Forecast goes at the next Update; until then it is not shown.
  const forecast = event.date < today ? undefined : forecasts.get(id)
  const footnote = (
    <Text variant="caption">
      A forecast is never a promise. It shows what your training points to, and
      it moves as you train.
    </Text>
  )
  if (forecast === 'changed')
    return (
      <Screen title="Forecast" back={back}>
        <View testID="forecast" className="gap-5">
          {header}
          <ForecastChanged />
          {change}
          {footnote}
        </View>
      </Screen>
    )
  if (forecast === undefined) {
    // A new Goal Event's Forecast comes with a later Update, so with a whole Update in this one simply has none yet.
    const state = screenState(false, update)
    const retry = () => void updateNow(db)
    return (
      <Screen title="Forecast" back={back}>
        <View testID="forecast" className="gap-5">
          {header}
          {race}
          {event.date < today ? (
            <View testID="forecast-passed">
              <EmptyState
                title="This goal event has passed"
                message="A forecast looks ahead, so a goal event whose day has passed has none."
              />
            </View>
          ) : (
            <Waiting
              waiting={state === 'loading'}
              placeholder={
                <Placeholder label="Bringing in your forecast">
                  <View className="gap-4">
                    <PlaceholderBlock className="h-40 w-full" />
                    <PlaceholderRows rows={3} />
                  </View>
                </Placeholder>
              }
              longer="Bringing in your forecast is taking longer than usual. It shows here once it arrives."
            >
              {state === 'failed' ? (
                <UpdateFailed
                  title="Your forecast did not come in"
                  onRetry={retry}
                />
              ) : (
                <View testID="forecast-none">
                  <EmptyState
                    title="No forecast yet"
                    message={
                      state === 'offline'
                        ? 'TrainWise works out a forecast once it has signal, and it shows here then, with how sure it is.'
                        : 'TrainWise works out a forecast for a new goal event with a later update. It shows here then, with how sure it is.'
                    }
                  />
                </View>
              )}
            </Waiting>
          )}
          {change}
        </View>
      </Screen>
    )
  }

  const described = describeForecast(forecast, {
    today,
    underPain,
    heldBefore: thresholdsHeldBefore(history),
  })
  const sport = event.sport
  // What would help most names the test, so the one TrainWise offered opens from here.
  const test = forecast.improvements
    .map(({ code, params }) =>
      code === 'refresh-threshold'
        ? waitingTestOf(waiting, String(params.sport))
        : undefined
    )
    .find((each) => each !== undefined)
  return (
    <Screen title="Forecast" back={back}>
      <View testID="forecast" className="gap-6">
        {header}
        {race}
        {described.stale ? (
          <View
            testID="forecast-worked-out"
            className="flex-row items-start gap-2"
          >
            <Icon
              name="clock"
              size={16}
              line="caption"
              colorClassName="accent-muted"
            />
            <Text variant="caption" className="flex-1">
              {`Worked out on ${formatLongDay(dateOf(forecast.day), dateOf(today))}. It catches up with your training at the next update.`}
            </Text>
          </View>
        ) : null}
        <ForecastSummary described={described} sport={sport} />
        <ForecastTargets targets={described.targets} />
        <ForecastReasons
          testID="forecast-helps"
          title="What would help most"
          items={described.reasons.helps}
          sport={sport}
        />
        {test === undefined ? null : (
          <Button
            testID="forecast-threshold-test"
            variant="outline"
            label="See the threshold test"
            onPress={() =>
              router.push({
                pathname: '/proposal/[id]',
                params: { id: test.id, from: 'Forecast' },
              })
            }
          />
        )}
        <ForecastReasons
          testID="forecast-gaps"
          title="Holding it back"
          items={limiterFirst(forecast.gaps, forecast.judgement, {
            heldBefore: thresholdsHeldBefore(history),
          })}
          sport={sport}
        />
        <ForecastReasons
          testID="forecast-rests"
          title="What it rests on"
          items={described.reasons.rests}
          sport={sport}
        />
        <ForecastHistory
          forecast={forecast}
          described={described}
          sport={sport}
          today={today}
        />
        {change}
        {footnote}
      </View>
    </Screen>
  )
}
