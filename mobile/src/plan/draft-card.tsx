import { View } from 'react-native'

import { formatDayOfYear } from '@/format/format'
import { Button } from '@/ui/button'
import { Text } from '@/ui/text'

import { whatChanged } from './changes'
import { dateOf } from './days'
import type { PlanRow } from './rows'

/**
 * The Draft waiting for approval: what it changes from the current Season
 * Plan, what it gives up and why, the way to look at it, and Approve, which
 * is the one next step.
 */
export function DraftCard({
  current,
  draft,
  looking,
  onLook,
  onApprove,
  today,
  tradeOffs,
}: {
  readonly current: PlanRow | undefined
  readonly draft: PlanRow
  /** Whether the screen shows the Draft rather than the current Season Plan. */
  readonly looking: boolean
  readonly onLook: () => void
  readonly onApprove: () => unknown
  readonly today: string
  /** What the Draft gave up and why, in words. */
  readonly tradeOffs: readonly string[]
}) {
  const drafted = formatDayOfYear(draft.draftedAt, dateOf(today))
  const changes =
    current === undefined ? [] : whatChanged(current, draft, today)
  return (
    <View
      testID="plan-draft"
      className="gap-3 rounded-2xl border border-border bg-accent-soft p-4"
    >
      <View className="gap-1">
        <Text variant="heading">
          {current === undefined
            ? 'Your first season plan'
            : 'A new draft of your plan'}
        </Text>
        <Text variant="caption" tone="foreground">
          {current === undefined
            ? `Drafted ${drafted}. Look through it, then approve it to start.`
            : `Drafted ${drafted} from your latest changes. Your plan stays as it is until you approve this.`}
        </Text>
      </View>
      {changes.length === 0 ? null : (
        <View
          accessible
          accessibilityLabel={`What changes. ${changes.join(' ')}`}
          className="gap-1"
        >
          {changes.map((line) => (
            <View key={line} className="flex-row gap-2">
              <Text accessibilityElementsHidden>•</Text>
              <Text className="flex-1">{line}</Text>
            </View>
          ))}
        </View>
      )}
      {tradeOffs.length === 0 ? null : (
        <View
          testID="draft-trade-offs"
          accessible
          accessibilityLabel={`What it gives up. ${tradeOffs.join(' ')}`}
          className="gap-1"
        >
          <Text variant="label">What it gives up</Text>
          {tradeOffs.map((line) => (
            <View key={line} className="flex-row gap-2">
              <Text accessibilityElementsHidden>•</Text>
              <Text className="flex-1">{line}</Text>
            </View>
          ))}
        </View>
      )}
      <Button
        testID="approve-draft"
        label={
          current === undefined ? 'Approve this plan' : 'Approve the draft'
        }
        onPress={onApprove}
      />
      {current === undefined ? null : (
        <Button
          testID="look-at-draft"
          variant="outline"
          label={looking ? 'Back to your current plan' : 'Look at the draft'}
          onPress={onLook}
        />
      )}
    </View>
  )
}
