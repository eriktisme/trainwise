import { router } from 'expo-router'
import { View } from 'react-native'

import { startConversation } from '@/coach/ask'
import { useCoachStatus } from '@/coach/status'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { goalEvents } from '@/db/schema'
import { FORECAST_TABLES, readForecastStates } from '@/forecast/rows'
import { formatDay } from '@/format/format'
import { useToday } from '@/format/today'
import { countdown } from '@/goal-events/next'
import { readGoalEvents } from '@/goal-events/rows'
import { whenAsking } from '@/insights/insight-sheet'
import { dateOf, dayOf } from '@/plan/days'
import { SectionScreen } from '@/progress/section-screen'
import {
  aheadInDateOrder,
  askAbout,
  workOnOf,
} from '@/progress/what-to-work-on'
import { GoalEventWorkView } from '@/progress/what-to-work-on-view'
import { EmptyState } from '@/ui/states'

const GOAL_EVENT_TABLES = [goalEvents]

/** Progress's What to work on section: each Goal Event ahead, in date order, with what goes well and what holds it back most. */
export default function WhatToWorkOnScreen() {
  const db = useDatabase()
  const today = dayOf(useToday())
  const status = useCoachStatus()
  const events = aheadInDateOrder(
    useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES),
    today
  )
  const forecasts = useLiveQuery(readForecastStates, FORECAST_TABLES)
  const askLater = whenAsking(status)
  return (
    <SectionScreen section="what-to-work-on">
      {events.length === 0 ? (
        <EmptyState
          title="No goal events ahead"
          message="Each goal event you add shows what goes well and what holds it back here."
        />
      ) : (
        <View className="gap-8 pt-1">
          {events.map((event) => {
            const forecast = forecasts.get(event.id)
            const work =
              typeof forecast === 'object'
                ? workOnOf(forecast.judgement)
                : undefined
            const question =
              work?.kind === 'judged' ? askAbout(event.name, work) : undefined
            return (
              <GoalEventWorkView
                key={event.id}
                event={{
                  id: event.id,
                  name: event.name,
                  when: `${formatDay(dateOf(event.date))} · ${event.priority} race · ${countdown(event.date, today)}`,
                  work,
                }}
                askLater={askLater}
                onAsk={
                  question === undefined
                    ? undefined
                    : () => {
                        const { conversationId } = startConversation(
                          db,
                          question
                        )
                        router.push(`/conversation/${conversationId}`)
                      }
                }
              />
            )
          })}
        </View>
      )}
    </SectionScreen>
  )
}
