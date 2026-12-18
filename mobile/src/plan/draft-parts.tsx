import { router } from 'expo-router'
import { Text as NativeText, View } from 'react-native'

import { useLiveQuery } from '@/db/live-query'
import { Button } from '@/ui/button'
import { Screen } from '@/ui/screen'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/text'

import { approveDraft, declineDraft } from './approve'
import {
  ACCEPTED_PROPOSAL_TABLES,
  DRAFT_WAITS,
  draftCannotAccept,
} from './rows'
import { usePlans } from './use-plans'

/** Accept and Decline, at the foot of every screen of a Draft's review, or why it cannot be accepted; each goes back to the Plan tab. */
export function ApproveFooter() {
  const { db, draft } = usePlans()
  const cannotAccept = useLiveQuery(draftCannotAccept, ACCEPTED_PROPOSAL_TABLES)
  const answer = (send: typeof approveDraft) => {
    if (draft === undefined) return undefined
    const sent = send(db, draft.id)
    router.dismissTo('/plan')
    return sent
  }
  return (
    <View className="gap-3">
      {cannotAccept === undefined ? (
        <Button
          testID="approve-draft-review"
          label="Accept the draft"
          onPress={() => answer(approveDraft)}
        />
      ) : (
        <Text testID="draft-cannot-accept" variant="caption" tone="foreground">
          {cannotAccept}
        </Text>
      )}
      <Button
        testID="decline-draft-review"
        variant={
          cannotAccept === undefined || cannotAccept === DRAFT_WAITS
            ? 'outline'
            : 'filled'
        }
        label="Decline"
        onPress={() => answer(declineDraft)}
      />
    </View>
  )
}

/** What a review screen shows once there is no Draft to compare, as when it was approved on another screen. */
export function NoDraft({ title }: { readonly title: string }) {
  return (
    <Screen title={title} back="Plan" backTo="/plan">
      <EmptyState
        title="No draft is waiting"
        message="It was accepted or declined, or a newer one replaced it. The Plan tab shows your plan as it is."
      />
    </Screen>
  )
}

/** "was 5 h", struck through, under what the Draft has now. */
export function Was({ text }: { readonly text: string }) {
  if (text === '') return null
  return (
    <NativeText className="font-sans text-sm text-muted line-through">
      {text}
    </NativeText>
  )
}

/** A small rounded label, such as "1 week longer". */
export function Tag({ text }: { readonly text: string }) {
  return (
    <View className="rounded-full bg-accent-soft px-2 py-0.5">
      <NativeText className="font-sans text-xs font-semibold text-accent">
        {text}
      </NativeText>
    </View>
  )
}
