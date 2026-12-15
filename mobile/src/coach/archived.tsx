import { View } from 'react-native'

import { useLiveQuery } from '@/db/live-query'
import { useToday } from '@/format/today'
import { Screen } from '@/ui/screen'
import { EmptyState } from '@/ui/states'

import { ConversationRow } from './conversation-row'
import { readConversationStates } from './conversations'
import { COACH_TABLES, CONVERSATION_TABLES, readMessages } from './rows'
import { conversationsOf } from './turn'

/**
 * The Conversations the Athlete archived, newest first, read from the phone.
 * A swipe left or a long press brings one back or deletes it, and asking it
 * something new brings it back on its own.
 */
export function ArchivedConversations() {
  const today = useToday()
  const { archived } = conversationsOf(
    useLiveQuery(readMessages, COACH_TABLES),
    useLiveQuery(readConversationStates, CONVERSATION_TABLES)
  )
  return (
    <Screen title="Archived" back="Coach" backTo="/coach">
      {archived.length === 0 ? (
        <EmptyState
          title="Nothing archived"
          message="Swipe a conversation left on the Coach tab to archive it. It comes back when you ask it something new."
        />
      ) : (
        <View testID="archived-conversations">
          {archived.map((conversation, at) => (
            <ConversationRow
              key={conversation.conversationId}
              conversation={conversation}
              today={today}
              archived
              last={at === archived.length - 1}
            />
          ))}
        </View>
      )}
    </Screen>
  )
}
