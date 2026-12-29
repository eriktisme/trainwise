import { router } from 'expo-router'
import { Text as NativeText, View } from 'react-native'

import { useLiveQuery } from '@/db/live-query'
import { Button } from '@/ui/button'
import { Screen } from '@/ui/screen'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/text'
import { keepTogether } from '@/format/format'

import { startChange } from '@/subscription/start-change'

import { approveDraft, declineDraft } from './approve'
import type { ExerciseChangeRow } from './compare-exercises'
import {
  ACCEPTED_PROPOSAL_TABLES,
  DRAFT_WAITS,
  draftCannotAccept,
} from './rows'
import { usePlans } from './use-plans'
import { spokenDetail } from './workout'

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
          onPress={() => startChange(db, () => answer(approveDraft))}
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

/** How VoiceOver reads a change of exercises: "Leg press, 3 times 6, was back squat, 3 times 6". */
export const spokenExercise = ({ name, tag, sets, was }: ExerciseChangeRow) =>
  spokenDetail(
    [name, tag.toLowerCase(), sets, was.replace(' · ', ', ')]
      .filter((part) => part !== '')
      .join(', ')
  )

/** One exercise that comes, goes or changes its sets, with what it was. */
export function ExerciseChangeLine({
  change: { name, tag, sets, was },
}: {
  readonly change: ExerciseChangeRow
}) {
  return (
    <View className="gap-0.5">
      <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
        <Text className="shrink font-medium">{name}</Text>
        {tag === '' ? null : <Tag text={tag} />}
        {sets === '' ? null : (
          <Text variant="caption">{keepTogether(sets)}</Text>
        )}
      </View>
      <Was text={keepTogether(was)} />
    </View>
  )
}
