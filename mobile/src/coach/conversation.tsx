import { router } from 'expo-router'
import { useMemo } from 'react'
import { Pressable, Text as NativeText } from 'react-native'

import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { Icon } from '@/ui/icon'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/text'

import { askAnew, tryAgain } from './ask'
import { CoachScreen } from './coach-screen'
import { Composer } from './composer'
import { useInFlight } from './in-flight'
import { COACH_TABLES, readConversation } from './rows'
import { useCoachStatus } from './status'
import { adviceAfter, shownTurn } from './turn'
import { supersededDrafts } from './pain-draft'
import { TurnView, WithoutCoach } from './turn-view'

function BackToCoach() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back to Coach"
      onPress={() =>
        router.canGoBack() ? router.back() : router.replace('/coach')
      }
      className="min-h-11 flex-row items-center gap-1 self-start active:opacity-70"
    >
      <Icon name="back" size={18} most={1.5} colorClassName="accent-accent" />
      <NativeText
        maxFontSizeMultiplier={1.5}
        className="font-sans text-base text-accent"
      >
        Coach
      </NativeText>
    </Pressable>
  )
}

/** One Conversation with the Coach, read from the phone, so it opens with no signal and follows an answer as it streams. */
export function Conversation({
  conversationId,
}: {
  readonly conversationId: string
}) {
  const db = useDatabase()
  const status = useCoachStatus()
  // One read per Conversation, so its live query stays the same from render to render.
  const read = useMemo(
    () => (database: Database) => readConversation(database, conversationId),
    [conversationId]
  )
  const inFlight = useInFlight()
  const turns = useLiveQuery(read, COACH_TABLES).map((turn) =>
    shownTurn(turn, inFlight)
  )
  const [first] = turns
  const superseded = supersededDrafts(turns)
  const advised = adviceAfter(turns)
  const last = turns.at(-1)
  const cannotAsk =
    status.kind === 'ended' ||
    status.kind === 'offline' ||
    status.kind === 'paused'
  const busy = turns.some(({ outcome }) => outcome === null)
  const send = (question: string) => askAnew(db, conversationId, question)

  return (
    <CoachScreen
      testID="conversation"
      followEnd
      header={<BackToCoach />}
      footer={<Composer status={status} busy={busy} onSend={send} />}
    >
      <Text variant="heading">{first?.question ?? 'Conversation'}</Text>
      {first === undefined ? (
        <EmptyState
          title="This conversation is not on this phone"
          message="Conversations arrive with the next update."
        />
      ) : (
        turns.map((turn) => (
          <TurnView
            key={turn.id}
            turn={turn}
            superseded={superseded}
            advised={advised.has(turn.id)}
            onRetry={() => tryAgain(db, turn)}
          />
        ))
      )}
      {cannotAsk && last !== undefined && !advised.has(last.id) ? (
        <WithoutCoach />
      ) : null}
    </CoachScreen>
  )
}
