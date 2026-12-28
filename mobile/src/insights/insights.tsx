import { showsWithoutAccess } from '@repo/contracts'
import { router } from 'expo-router'
import { AccessibilityInfo, Pressable, View } from 'react-native'

import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { useFlag } from '@/flags/use-flag'
import { saveChange } from '@/outbox/send'
import { useToday } from '@/format/today'
import { useAccessEnded } from '@/subscription/ended'
import { dayOf } from '@/time-off/rules'
import { Icon } from '@/ui/icon'
import { Text } from '@/ui/text'

import { INSIGHT_TABLES, readInsightInputs } from './rows'
import { type InsightView, insightViews, ridingOn } from './view'

/** Every open Insight in words, oldest first. */
export const useInsightViews = (): InsightView[] => {
  const inputs = useLiveQuery(readInsightInputs, INSIGHT_TABLES)
  const today = useToday()
  const bestsShown = useFlag('progress-bests')
  const day = dayOf(today)
  // As the server drops them, also on a phone that has not updated since.
  const rows =
    useAccessEnded() === undefined
      ? inputs.rows
      : inputs.rows.filter((row) => showsWithoutAccess(row, day))
  return insightViews({ ...inputs, rows }, today, bestsShown)
}

/** The Insights riding on a waiting Proposal of either kind, by that Proposal's ID. */
export const useRidingInsights = () => ridingOn(useInsightViews())

/** The warnings that stand alone, with no waiting Proposal to ride on; Wins show in their own banner. */
export const useStandingInsights = () =>
  useInsightViews().filter(({ opens, win }) => opens === undefined && !win)

/** The Wins on the phone, newest first. */
export const useWins = () =>
  useInsightViews()
    .filter(({ win }) => win)
    .toReversed()

export const openInsight = (id: string) => router.push(`/insight/${id}`)

/** Takes an Insight off every phone of the Athlete's: here at once, and on the others at their next Update. */
export const dismissInsight = (db: Database, id: string) => {
  saveChange(db, { name: 'dismissInsight', payload: { id } })
  AccessibilityInfo.announceForAccessibility(
    'Dismissed on every phone of yours.'
  )
}

/** What TrainWise noticed, at the top of the Proposal that answers it; it opens the Insight's sheet. */
export function NoticedBand({ insight }: { readonly insight: InsightView }) {
  return (
    <Pressable
      testID="insight-band"
      accessibilityRole="button"
      accessibilityLabel={`TrainWise noticed: ${insight.title}`}
      accessibilityHint="Opens what TrainWise noticed and its numbers"
      onPress={() => openInsight(insight.id)}
      className="min-h-11 flex-row items-start gap-2 border-b border-border pb-3 active:opacity-70"
    >
      <Icon
        name={insight.icon}
        size={18}
        line="caption"
        colorClassName="accent-muted"
      />
      <View className="flex-1 gap-0.5">
        <Text variant="caption">TrainWise noticed</Text>
        <Text className="font-semibold">{insight.title}</Text>
      </View>
      <Icon
        name="forward"
        size={18}
        line="caption"
        colorClassName="accent-muted"
      />
    </Pressable>
  )
}
