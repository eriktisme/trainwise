import { router } from 'expo-router'
import { Keyboard, View } from 'react-native'

import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { activities } from '@/db/schema'
import { AccessEndedLine } from '@/subscription/ended'
import { useToday } from '@/format/today'
import { useHomePlan } from '@/home/today-plan'
import { WITHOUT_COACH } from '@/pain/advice'
import { dayOf } from '@/plan/days'
import type { Database } from '@/db/database'
import { TabBar } from '@/tabs/tab-top'
import { Chip } from '@/ui/chip'
import { ListRow } from '@/ui/list-row'
import { Text } from '@/ui/text'
import { useConsents } from '@/consents/consents'

import { AiLabel } from './ai-label'
import { startConversation } from './ask'
import { CoachConsentStep, CoachKeptOff } from './coach-consent'
import { CoachScreen } from './coach-screen'
import { Composer } from './composer'
import { ConversationRow } from './conversation-row'
import { readConversationStates } from './conversations'
import { COACH_TABLES, CONVERSATION_TABLES, readMessages } from './rows'
import { useCoachStatus } from './status'
import { conversationsOf } from './turn'

const readTrained = (db: Database) =>
  db
    .select({
      id: activities.id,
      sport: activities.sport,
      startedAt: activities.startedAt,
      durationSeconds: activities.durationSeconds,
      workoutId: activities.workoutId,
      match: activities.match,
    })
    .from(activities)
    .all()

const TRAINED_TABLES = [activities]

const WHY_TODAY = 'Why is today’s workout planned the way it is?'

/** Today's first Workout, for Why today's workout?, or undefined on a day without one. */
const useTodayWorkout = () => {
  const trained = useLiveQuery(readTrained, TRAINED_TABLES)
  const plan = useHomePlan(dayOf(useToday()), trained)
  if (plan.day?.kind !== 'training') return undefined
  return plan.day.workouts.find((workout) => !workout.isGoalEvent)
}

/**
 * The Coach tab: what waits for the Athlete, topics to ask about, and their
 * earlier Conversations, with the composer below. Asking anything opens a
 * new Conversation. With no signal or past this month's limit, Why today's
 * workout? opens the Workout and the reasons the plan recorded for it.
 */
export function CoachStart() {
  const db = useDatabase()
  const status = useCoachStatus()
  const today = useToday()
  const workout = useTodayWorkout()
  const { earlier, archived } = conversationsOf(
    useLiveQuery(readMessages, COACH_TABLES),
    useLiveQuery(readConversationStates, CONVERSATION_TABLES)
  )
  const ready = status.kind === 'ready'
  const ended = status.kind === 'ended' ? status.what : undefined
  const coach = useConsents().coach

  const ask = (question: string) => {
    const { conversationId } = startConversation(db, question)
    // The tab stays mounted under the Conversation, so its composer would still hold the keyboard on the way back.
    Keyboard.dismiss()
    router.push(`/conversation/${conversationId}`)
  }
  const whyToday = () => {
    if (workout === undefined) return
    if (ready) ask(WHY_TODAY)
    else if (workout.opens !== undefined)
      router.push({
        pathname: '/workout/[id]',
        params: { id: workout.opens, from: 'Coach' },
      })
  }

  // Asked only of an Athlete the Coach could answer.
  if (coach === null && !ended)
    return <CoachConsentStep returning={earlier.length + archived.length > 0} />

  return (
    <CoachScreen
      testID="coach"
      aboveTabs
      bar={<TabBar title="Coach" from="Coach" />}
      footer={<Composer status={status} onSend={ask} />}
    >
      <View className="flex-row flex-wrap items-center gap-2">
        <Text variant="title">Coach</Text>
        <AiLabel />
      </View>
      {ended ? (
        <AccessEndedLine ended={ended} />
      ) : coach ? null : (
        <CoachKeptOff />
      )}
      <View className="gap-2">
        <Text variant="heading">Ask about</Text>
        <View className="flex-row flex-wrap gap-2">
          {workout === undefined ? null : (
            <Chip
              testID="topic-why-today"
              label="Why today’s workout?"
              onPress={whyToday}
            />
          )}
          <Chip
            testID="topic-week"
            label="How was my week?"
            disabled={!ready}
            onPress={() => ask('How was my week?')}
          />
          <Chip
            testID="topic-change"
            label="Change a workout"
            disabled={!ready}
            onPress={() => ask('I’d like to change a workout.')}
          />
          <Chip
            testID="topic-pain"
            label="Something hurts"
            onPress={() => router.push('/pain?from=Coach')}
          />
        </View>
        {(status.kind === 'offline' || status.kind === 'paused') &&
        workout !== undefined ? (
          <Text variant="caption">
            Why today’s workout? shows the reasons your plan recorded for it
            until the Coach can answer again.
          </Text>
        ) : null}
        {ended || status.kind === 'offline' || status.kind === 'paused' ? (
          <Text
            testID="coach-without-answer"
            variant="caption"
            tone="foreground"
          >
            {WITHOUT_COACH}
          </Text>
        ) : null}
      </View>
      {earlier.length === 0 && archived.length === 0 ? (
        !coach || ended ? null : (
          <Text variant="caption">
            Ask the Coach about your plan, your training or what to change. It
            explains and suggests, and your plan changes only when you accept.
          </Text>
        )
      ) : (
        <View className="gap-1">
          <Text variant="heading">Earlier</Text>
          <View>
            {earlier.map((conversation, at) => (
              <ConversationRow
                key={conversation.conversationId}
                conversation={conversation}
                today={today}
                last={at === earlier.length - 1 && archived.length === 0}
              />
            ))}
            {archived.length === 0 ? null : (
              <ListRow
                testID="archived-row"
                title="Archived"
                value={String(archived.length)}
                accessibilityLabel={`Archived, ${archived.length === 1 ? '1 conversation' : `${archived.length} conversations`}`}
                onPress={() => router.push('/archived-conversations')}
                last
              />
            )}
          </View>
        </View>
      )}
    </CoachScreen>
  )
}
