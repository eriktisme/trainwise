import { router } from 'expo-router'
import { AccessibilityInfo, Pressable, View } from 'react-native'

import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { saveChange } from '@/outbox/send'
import { useToday } from '@/format/today'
import { Icon } from '@/ui/icon'
import { ListRow } from '@/ui/list-row'
import { Text } from '@/ui/text'

import { INSIGHT_TABLES, readInsightInputs } from './rows'
import { type InsightView, insightViews, ridingOn } from './view'

/** Every open Insight in words, oldest first. */
export const useInsightViews = (): InsightView[] => {
  const inputs = useLiveQuery(readInsightInputs, INSIGHT_TABLES)
  const today = useToday()
  return insightViews(inputs, today)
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

/** One row on Home for the Insights that stand alone, opening the Coach tab, where each one waits; left out when there are none. */
export function HomeInsights() {
  return (
    <HomeInsightsRow
      standing={useStandingInsights()}
      onOpen={() => router.navigate('/coach')}
    />
  )
}

/** The Home row itself, for the Insights given. */
export function HomeInsightsRow({
  standing,
  onOpen,
}: {
  readonly standing: readonly InsightView[]
  readonly onOpen: () => void
}) {
  const [first] = standing
  if (first === undefined) return null
  return (
    <View
      testID="home-insights"
      className="rounded-2xl border border-border px-4"
    >
      <ListRow
        title={
          standing.length === 1
            ? 'TrainWise noticed something'
            : `TrainWise noticed ${standing.length} things`
        }
        // The first one by name, so the row stays short at the largest text sizes, whatever the count.
        detail={
          standing.length === 1
            ? first.title
            : `${first.title} and ${standing.length - 1} more`
        }
        hint="Opens the Coach, where each one waits"
        onPress={onOpen}
        last
      />
    </View>
  )
}
