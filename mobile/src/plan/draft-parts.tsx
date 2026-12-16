import { router } from 'expo-router'
import { Text as NativeText, View } from 'react-native'

import { useLiveQuery } from '@/db/live-query'
import { Button } from '@/ui/button'
import { Screen } from '@/ui/screen'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/text'

import { approveDraft } from './approve'
import { ACCEPTED_PROPOSAL_TABLES, draftCannotAccept } from './rows'
import { usePlans } from './use-plans'

/** Approve, at the foot of every screen of a Draft's review, or why it cannot be accepted; it goes back to the Plan tab, which shows the plan approved. */
export function ApproveFooter() {
  const { db, draft } = usePlans()
  const cannotAccept = useLiveQuery(draftCannotAccept, ACCEPTED_PROPOSAL_TABLES)
  if (cannotAccept !== undefined)
    return (
      <Text testID="draft-cannot-accept" variant="caption" tone="foreground">
        {cannotAccept}
      </Text>
    )
  return (
    <Button
      testID="approve-draft-review"
      label="Accept the draft"
      onPress={() => {
        if (draft === undefined) return undefined
        const sent = approveDraft(db, draft.id)
        router.dismissTo('/plan')
        return sent
      }}
    />
  )
}

/** What a review screen shows once there is no Draft to compare, as when it was approved on another screen. */
export function NoDraft({ title }: { readonly title: string }) {
  return (
    <Screen title={title} back="Plan" backTo="/plan">
      <EmptyState
        title="No draft is waiting"
        message="It was accepted, or a newer one replaced it. The Plan tab shows your plan as it is."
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
