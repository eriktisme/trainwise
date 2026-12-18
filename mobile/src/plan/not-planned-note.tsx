import { View } from 'react-native'

import { formatDayOfYear } from '@/format/format'
import { Button } from '@/ui/button'
import { LoadingState } from '@/ui/states'
import { Text } from '@/ui/text'

import { dateOf } from './days'
import { changeLine, type NotPlannedRow } from './not-planned'

/**
 * What the plan leaves out since the Athlete declined a Draft, so a race
 * they added is never missing from it without them seeing why, and the way
 * to draft it in after all.
 */
export function NotPlannedNote({
  drafting,
  notPlanned,
  onDraft,
  today,
}: {
  readonly drafting: boolean
  readonly notPlanned: NotPlannedRow
  readonly onDraft: () => unknown
  readonly today: string
}) {
  const lines = notPlanned.changes.flatMap(
    (change) => changeLine(change, today) ?? []
  )
  const declined = formatDayOfYear(notPlanned.declinedAt, dateOf(today))
  return (
    <View
      testID="not-planned"
      className="gap-3 rounded-2xl border border-border bg-surface p-4"
    >
      <View className="gap-1">
        <Text variant="heading">Not in your plan</Text>
        <Text variant="caption" tone="foreground">
          {`You declined the draft made from these on ${declined}. They stay saved, but your plan does not train for them.`}
        </Text>
      </View>
      <View accessible accessibilityLabel={lines.join('. ')} className="gap-1">
        {lines.map((line) => (
          <View key={line} className="flex-row gap-2">
            <Text accessibilityElementsHidden>•</Text>
            <Text className="flex-1">{line}</Text>
          </View>
        ))}
      </View>
      {drafting ? (
        <LoadingState label="Drafting your plan" />
      ) : (
        <Button
          testID="draft-with-them"
          variant="plain"
          label="Draft a plan with them"
          onPress={onDraft}
        />
      )}
    </View>
  )
}
