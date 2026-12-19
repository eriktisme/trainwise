import { View } from 'react-native'

import { conditionOf } from '@/condition/condition'
import { readTraining, TRAINING_TABLES } from '@/condition/training'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { activities, goalEvents, updateState } from '@/db/schema'
import { useFlag } from '@/flags/use-flag'
import { FORECAST_TABLES, readForecastStates } from '@/forecast/rows'
import { useToday } from '@/format/today'
import { readGoalEvents } from '@/goal-events/rows'
import {
  MISSED_TABLES,
  readMissed,
  readSeasonPlans,
  SEASON_PLAN_TABLES,
} from '@/plan/rows'
import { rangeStart } from '@/analytics/hours'
import {
  cardShare,
  CARD_WEEKS,
  easyAndHardLine,
  easyWeeks,
  readZonedSince,
  ZONED_TABLES,
} from '@/progress/easy-and-hard'
import { bestsLine, bestsOf } from '@/progress/bests'
import { BESTS_TABLES, readBestsActivities } from '@/progress/bests-rows'
import { gettingFitterLine } from '@/progress/getting-fitter'
import { headlineOf, workoutsThisMonth } from '@/progress/headline'
import {
  HeadlineCard,
  type IndexRow,
  SectionRows,
} from '@/progress/progress-index'
import {
  fitnessLine,
  forecastsLine,
  nextGoalEvent,
  shownSections,
} from '@/progress/sections'
import { useGettingFitter } from '@/progress/use-getting-fitter'
import { whatToWorkOnLine } from '@/progress/what-to-work-on'
import { TabActions, TabMark, TabStatus } from '@/tabs/tab-top'
import { useToday as useCalendarDay } from '@/time-off/today'
import { Screen } from '@/ui/screen'
import { NotYet } from '@/update/not-yet'
import { screenState } from '@/update/screen-state'

const readUpdate = (db: Database) => db.select().from(updateState).get()

const readDone = (db: Database) =>
  db.select({ workoutId: activities.workoutId }).from(activities).all()

const UPDATE_TABLES = [updateState]
const GOAL_EVENT_TABLES = [goalEvents]
const ACTIVITY_TABLES = [activities]

/** Progress: the month's good news, then a short index of its sections, each opening its own screen. */
export default function Progress() {
  const training = useLiveQuery(readTraining, TRAINING_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const forecasts = useLiveQuery(readForecastStates, FORECAST_TABLES)
  const plans = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const trained = useLiveQuery(readDone, ACTIVITY_TABLES)
  const measured = useLiveQuery(readBestsActivities, BESTS_TABLES)
  const day = useCalendarDay()
  const now = useToday()
  const zoned = useLiveQuery(
    readZonedSince(rangeStart(CARD_WEEKS, now)),
    ZONED_TABLES
  )
  const missed = useLiveQuery(readMissed, MISSED_TABLES)
  const flagged = {
    'progress-what-to-work-on': useFlag('progress-what-to-work-on'),
    'progress-bests': useFlag('progress-bests'),
    'progress-getting-fitter': useFlag('progress-getting-fitter'),
    'progress-easy-and-hard': useFlag('progress-easy-and-hard'),
  }

  const gettingFitter = useGettingFitter()

  const forecastsShown = forecastsLine(events, forecasts, day)
  const workOnShown = whatToWorkOnLine(events, forecasts, day)
  const bestsShown = bestsLine([
    ...bestsOf(measured, 'run', now),
    ...bestsOf(measured, 'ride', now),
  ])
  const fitterShown = gettingFitterLine(gettingFitter.signs)
  const fitnessShown =
    training.length === 0 ? undefined : fitnessLine(conditionOf(training, now))
  const easyShare = cardShare(
    easyWeeks(zoned, plans.current, CARD_WEEKS, now, new Set(missed.keys()))
  )
  const rows = shownSections<IndexRow>(
    [
      forecastsShown === undefined
        ? undefined
        : {
            section: 'forecasts',
            line: forecastsShown,
            pathname: '/forecasts',
          },
      workOnShown === undefined
        ? undefined
        : {
            section: 'what-to-work-on',
            line: workOnShown,
            pathname: '/what-to-work-on',
          },
      bestsShown === undefined
        ? undefined
        : { section: 'bests', line: bestsShown, pathname: '/bests' },
      fitterShown === undefined
        ? undefined
        : {
            section: 'getting-fitter',
            line: fitterShown,
            pathname: '/getting-fitter',
          },
      easyShare === undefined
        ? undefined
        : {
            section: 'easy-and-hard',
            line: easyAndHardLine(easyShare),
            pathname: '/easy-and-hard',
          },
      fitnessShown === undefined
        ? undefined
        : {
            section: 'fitness-and-fatigue',
            line: fitnessShown,
            pathname: '/fitness-and-fatigue',
          },
    ],
    (flag) => flagged[flag]
  )

  const done = new Set(trained.flatMap(({ workoutId }) => workoutId ?? []))
  const next = nextGoalEvent(events, day)
  const forecast = next === undefined ? undefined : forecasts.get(next.id)
  const headline = headlineOf({
    today: day,
    forecast: typeof forecast === 'object' ? forecast : undefined,
    threshold: gettingFitter.thresholdFact,
    workouts: workoutsThisMonth(
      (plans.current?.phases ?? []).flatMap(({ weeks }) =>
        weeks.flatMap(({ workouts }) => workouts)
      ),
      done,
      day
    ),
  })
  const state = screenState(rows.length > 0, update)

  return (
    <Screen
      title="Progress"
      leading={<TabMark />}
      action={<TabActions from="Progress" />}
      below={<TabStatus />}
    >
      {state === 'ready' ? (
        <View className="gap-5">
          {headline === undefined ? null : <HeadlineCard headline={headline} />}
          <SectionRows rows={rows} />
        </View>
      ) : (
        <NotYet
          state={state}
          empty={{
            title: 'No progress yet',
            message:
              'Your fitness, fatigue and form show up here once your training history is in.',
          }}
        />
      )}
    </Screen>
  )
}
