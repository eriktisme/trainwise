import { router } from 'expo-router'
import { useMemo, useRef } from 'react'
import {
  type HostInstance,
  Pressable,
  Text as NativeText,
  View,
} from 'react-native'

import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { Icon } from '@/ui/icon'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/text'

import { askAnew, stopCoach, tryAgain } from './ask'
import { CoachScreen } from './coach-screen'
import { Composer } from './composer'
import { inFlight } from './in-flight'
import { COACH_TABLES, readConversation } from './rows'
import { useCoachStatus } from './status'
import { adviceAfter, readFromTop, shownTurn } from './turn'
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
    // Who is in flight is read with the turns: a frame apart, an answer that just landed would show as dropped.
    () => (database: Database) =>
      readConversation(database, conversationId).map((turn) =>
        shownTurn(turn, inFlight())
      ),
    [conversationId]
  )
  const turns = useLiveQuery(read, COACH_TABLES)
  const [first] = turns
  const superseded = supersededDrafts(turns)
  const advised = adviceAfter(turns)
  const last = turns.at(-1)
  const cannotAsk =
    status.kind === 'ended' ||
    status.kind === 'offline' ||
    status.kind === 'paused'
  const answering = turns.find(({ outcome }) => outcome === null)
  const newestTurn = useRef<HostInstance | null>(null)
  const newestQuestion = useRef<HostInstance | null>(null)
  const send = (question: string) => askAnew(db, conversationId, question)

  return (
    <CoachScreen
      testID="conversation"
      newest={
        last === undefined
          ? undefined
          : {
              id: last.id,
              answering: answering !== undefined,
              fromTop: readFromTop(last),
              turn: newestTurn,
              question: newestQuestion,
            }
      }
      header={<BackToCoach />}
      footer={
        <Composer
          status={status}
          onStop={answering && (() => stopCoach(db, answering))}
          onSend={send}
        />
      }
    >
      <Text variant="heading">{first?.question ?? 'Conversation'}</Text>
      {first === undefined ? (
        <EmptyState
          title="This conversation is not on this phone"
          message="Conversations arrive with the next update."
        />
      ) : (
        turns.map((turn) => (
          <View
            key={turn.id}
            ref={turn === last ? newestTurn : undefined}
            collapsable={false}
          >
            <TurnView
              turn={turn}
              questionView={turn === last ? newestQuestion : undefined}
              superseded={superseded}
              advised={advised.has(turn.id)}
              onRetry={() => tryAgain(db, turn)}
            />
          </View>
        ))
      )}
      {cannotAsk && last !== undefined && !advised.has(last.id) ? (
        <WithoutCoach />
      ) : null}
    </CoachScreen>
  )
}
