import { router } from 'expo-router'
import { Alert } from 'react-native'

import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'
import { formatDay } from '@/format/format'
import { saveChange } from '@/outbox/send'
import { ListRow } from '@/ui/list-row'
import { SwipeRow, type SwipeAction } from '@/ui/swipe-row'

import type { ConversationSummary } from './turn'

const confirmDelete = (
  db: Database,
  { conversationId, title }: ConversationSummary
) =>
  Alert.alert(
    'Delete this conversation?',
    `“${title}” and the Coach’s answers are erased from all your devices. Proposals and Pain Reports made in it stay.`,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          saveChange(db, {
            name: 'deleteConversation',
            payload: { id: conversationId },
          }),
      },
    ]
  )

/**
 * One Conversation in the Coach tab's lists, which opens it. A swipe right
 * pins or unpins it, a swipe left archives or unarchives it or deletes it,
 * and a long press or VoiceOver offers the same.
 */
export function ConversationRow({
  conversation,
  today,
  archived = false,
  last,
}: {
  readonly conversation: ConversationSummary
  readonly today: Date
  /** In the Archived list, where it can only come back or go. */
  readonly archived?: boolean
  readonly last: boolean
}) {
  const db = useDatabase()
  const id = conversation.conversationId
  const change = (
    name:
      | 'pinConversation'
      | 'unpinConversation'
      | 'archiveConversation'
      | 'unarchiveConversation'
  ) => saveChange(db, { name, payload: { id } })

  const pin: SwipeAction = conversation.pinned
    ? {
        label: 'Unpin',
        symbol: 'pin.slash',
        icon: 'pin',
        testID: 'conversation-unpin',
        onPress: () => change('unpinConversation'),
      }
    : {
        label: 'Pin',
        symbol: 'pin',
        icon: 'pin',
        testID: 'conversation-pin',
        onPress: () => change('pinConversation'),
      }
  const archive: SwipeAction = archived
    ? {
        label: 'Unarchive',
        symbol: 'tray.and.arrow.up',
        icon: 'archive',
        tone: 'muted',
        testID: 'conversation-unarchive',
        onPress: () => change('unarchiveConversation'),
      }
    : {
        label: 'Archive',
        symbol: 'archivebox',
        icon: 'archive',
        tone: 'muted',
        testID: 'conversation-archive',
        onPress: () => change('archiveConversation'),
      }
  const remove: SwipeAction = {
    label: 'Delete',
    symbol: 'trash',
    icon: 'trash',
    destructive: true,
    testID: 'conversation-delete',
    onPress: () => confirmDelete(db, conversation),
  }
  const leading = archived ? [] : [pin]
  const trailing = [archive, remove]
  const count =
    conversation.messages === 1
      ? '1 message'
      : `${conversation.messages} messages`

  return (
    <SwipeRow leading={leading} trailing={trailing}>
      <ListRow
        testID="conversation-row"
        title={conversation.title}
        detail={[
          conversation.pinned ? 'Pinned' : undefined,
          formatDay(conversation.lastAskedAt, today),
          count,
        ]
          .filter((part) => part !== undefined)
          .join(' · ')}
        onPress={() => router.push(`/conversation/${id}`)}
        actions={[...leading, ...trailing]}
        last={last}
      />
    </SwipeRow>
  )
}
