import { useLocalSearchParams } from 'expo-router'

import { Conversation } from '@/coach/conversation'

/** One Conversation with the Coach, above the tabs. */
export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <Conversation conversationId={id} />
}
