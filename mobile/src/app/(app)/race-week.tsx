import { router, useLocalSearchParams } from 'expo-router'
import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { formatLongDay, keepTogether } from '@/format/format'
import { describeForecast } from '@/forecast/describe'
import { RaceForecastCard } from '@/forecast/forecast-view'
import { FORECAST_TABLES, readForecastStates } from '@/forecast/rows'
import { GOAL_EVENT_TABLES, readGoalEvents } from '@/goal-events/rows'
import { AREA_NAMES } from '@/pain/advice'
import { readSeasonPlans, SEASON_PLAN_TABLES } from '@/plan/rows'
import { workoutTitle } from '@/plan/workout'
import { findWorkout, workoutSummary } from '@/plan/workout-detail'
import { fuellingChecklist } from '@/fuelling/fuelling'
import { describePacing } from '@/race-week/pacing'
import {
  answerFor,
  countdown,
  daysToGo,
  pacingGate,
  painAdvice,
  painLine,
  raceConfirm,
  showsToday,
  shownPacing,
  taperLeft,
} from '@/race-week/race-week'
import {
  RaceFuelling,
  RacePacing,
  RaceTaper,
  RaceUnderPain,
  type TaperRow,
} from '@/race-week/race-week-view'
import {
  ANSWER_TABLES,
  RACE_WEEK_TABLES,
  readFuellingTicks,
  readRaceAnswers,
  readRaceWeeks,
  saveRaceAnswer,
  TICK_TABLES,
  toggleTick,
} from '@/race-week/rows'
import { readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { dateOf } from '@/time-off/rules'
import { useToday } from '@/time-off/today'
import { updateNow } from '@/update/background'
import { LastUpdatedLine } from '@/update/last-updated-line'
import { screenState } from '@/update/screen-state'
import { UpdateFailed } from '@/update/update-failed'
import { Screen } from '@/ui/screen'
import {
  Placeholder,
  PlaceholderBlock,
  PlaceholderRows,
} from '@/ui/placeholder'
import { Waiting } from '@/ui/waiting'
import { EmptyState, ErrorState } from '@/ui/states'
import { Text } from '@/ui/text'
import {
  PAIN_REPORT_TABLES,
  SENT_PAIN_TABLES,
  readPainReports,
  readSentPain,
} from '@/pain/rows'
import { UPDATE_TABLES, readUpdate } from '@/update/state'

/** A Goal Event's Race Week: its Pacing Plan, the Taper left and the Fuelling Checklist, read from the phone so it opens offline. */
export default function RaceWeekScreen() {
  const { id, target } = useLocalSearchParams<{
    id: string
    /** The Target whose pacing is on screen, kept in the route so it needs no state. */
    target?: string
  }>()
  const db = useDatabase()
  const today = useToday()
  const weeks = useLiveQuery(readRaceWeeks, RACE_WEEK_TABLES)
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const ticks = useLiveQuery(readFuellingTicks, TICK_TABLES)
  const answers = useLiveQuery(readRaceAnswers, ANSWER_TABLES)
  const pains = useLiveQuery(readPainReports, PAIN_REPORT_TABLES)
  const sent = useLiveQuery(readSentPain, SENT_PAIN_TABLES)
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const { current } = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const forecasts = useLiveQuery(readForecastStates, FORECAST_TABLES)

  const week = weeks.find(
    (each) =>
      each.goalEventId === id && showsToday(each, { events, timeOff }, today)
  )
  if (week === undefined) {
    const retry = () => void updateNow(db)
    const state = screenState(false, update)
    return (
      <Screen title="Race week" back="Home">
        <Waiting
          waiting={state === 'loading'}
          placeholder={
            <Placeholder label="Bringing in your race week">
              <View className="gap-4">
                <PlaceholderBlock className="h-6 w-32" />
                <PlaceholderBlock className="h-24 w-full" />
                <PlaceholderBlock className="h-40 w-full" />
                <PlaceholderRows rows={3} />
              </View>
            </Placeholder>
          }
          longer="Bringing in your race week is taking longer than usual. It shows here once it arrives."
        >
          {state === 'offline' ? (
            <ErrorState
              title="No signal yet"
              message="TrainWise needs signal once to bring in your race week. After that it stays on this phone."
              onRetry={retry}
            />
          ) : state === 'failed' ? (
            <UpdateFailed
              title="Your race week did not come in"
              onRetry={retry}
            />
          ) : (
            <EmptyState
              title="No race week now"
              message="A race week starts 7 days before an A or B goal event and ends on the day itself."
            />
          )}
        </Waiting>
      </Screen>
    )
  }

  const event = events.find((each) => each.id === week.goalEventId)
  const days = daysToGo(week.date, today)
  const raceDay = days === 0
  const sentIds = new Set(sent.map(({ id: each }) => each))
  const confirm = raceConfirm(
    week.confirm,
    pains,
    new Set(
      pains.map(({ id: each }) => each).filter((each) => !sentIds.has(each))
    ),
    week.date
  )
  const answer = answerFor(answers, week.goalEventId, confirm)
  const gate = pacingGate(confirm, answer)
  const views = shownPacing(week.pacing, confirm, answer).flatMap((pacing) => {
    const view = describePacing(pacing)
    return view === undefined ? [] : [view]
  })
  const fuelling = fuellingChecklist(
    week.fuelling,
    ticks
      .filter(({ goalEventId }) => goalEventId === week.goalEventId)
      .map(({ code }) => code),
    raceDay
  )
  const names = new Map(events.map((each) => [each.id, each.name]))
  const taper: TaperRow[] = taperLeft(
    week.taper.flatMap((workoutId) => {
      const found =
        current === undefined ? undefined : findWorkout(current, workoutId)
      return found === undefined ? [] : [{ ...found.workout, id: workoutId }]
    }),
    week.date,
    today
  ).map((workout) => ({
    id: workout.id,
    title: workoutTitle(
      workout,
      workout.goalEventId === null ? undefined : names.get(workout.goalEventId)
    ),
    detail: keepTogether(
      [
        formatLongDay(dateOf(workout.date), dateOf(today)),
        workoutSummary(workout),
      ]
        .filter((part) => part !== '')
        .join(' · ')
    ),
    onPress: () =>
      workout.kind === 'goal-event'
        ? router.push({
            pathname: '/forecast',
            params: { id: workout.goalEventId ?? '', from: 'Race week' },
          })
        : router.push({
            pathname: '/workout/[id]',
            params: { id: workout.id, from: 'Race week' },
          }),
  }))

  const openGoalEvent = () =>
    router.push({ pathname: '/goal-event', params: { id: week.goalEventId } })
  const answerWith = (given: 'racing' | 'not-racing') => {
    if (confirm === null) return
    saveRaceAnswer(db, week, confirm, given)
    if (given === 'not-racing') openGoalEvent()
  }
  const pain =
    confirm === null
      ? undefined
      : pains.find(({ id: each }) => each === confirm.pain)

  const pacing =
    gate === 'show' ? (
      <RacePacing
        views={views}
        shown={target}
        onShow={(tab) => router.setParams({ target: tab })}
      />
    ) : confirm === null ? null : (
      <RaceUnderPain
        gate={gate}
        told={painLine(
          confirm,
          pain === undefined ? undefined : AREA_NAMES[pain.area].toLowerCase(),
          formatLongDay(dateOf(confirm.reportedOn), dateOf(today))
        )}
        {...painAdvice(confirm, pain?.area)}
        onRacing={() => answerWith('racing')}
        onNotRacing={() => answerWith('not-racing')}
        onOpenGoalEvent={openGoalEvent}
      />
    )
  const forecast = forecasts.get(week.goalEventId)
  // Under pain the screen asks first and never nudges towards a faster time, so the Forecast waits with the pacing and leaves out the stretch Target.
  const forecastCard =
    gate !== 'show' || forecast === undefined ? null : (
      <RaceForecastCard
        forecast={
          forecast === 'changed'
            ? forecast
            : describeForecast(forecast, { today, underPain: confirm !== null })
        }
        onOpen={() =>
          router.push({
            pathname: '/forecast',
            params: { id: week.goalEventId, from: 'Race week' },
          })
        }
      />
    )
  const checklist = (
    <RaceFuelling
      fuelling={fuelling}
      onToggle={(code, ticked) => toggleTick(db, week, code, ticked)}
    />
  )

  return (
    <Screen
      title={event?.name ?? 'Race week'}
      eyebrow={formatLongDay(dateOf(week.date), dateOf(today))}
      back="Home"
    >
      <View testID="race-week" className="gap-1">
        <View className="flex-row flex-wrap items-center gap-2">
          <View className="rounded-full bg-surface px-2.5 py-1">
            <Text testID="race-countdown" variant="label">
              {countdown(days)}
            </Text>
          </View>
          <Text variant="caption">
            {event === undefined
              ? 'Race week'
              : `Race week · ${event.priority} goal event`}
          </Text>
        </View>
        <LastUpdatedLine />
      </View>
      {/* Race order all week; on the day the taper is done, so pacing and the morning's steps lead. */}
      <View className="gap-8 pt-2">
        {forecastCard}
        {pacing}
        {raceDay ? null : <RaceTaper rows={taper} />}
        {checklist}
      </View>
    </Screen>
  )
}
