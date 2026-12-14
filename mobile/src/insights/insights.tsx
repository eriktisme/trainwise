import { router } from 'expo-router'
import { Pressable, View } from 'react-native'

import { useLiveQuery } from '@/db/live-query'
import { useToday } from '@/format/today'
import { useCoachTabOn } from '@/tabs/dev-settings'
import { Icon } from '@/ui/icon'
import { ListRow } from '@/ui/list-row'
import { Text } from '@/ui/text'

import { INSIGHT_TABLES, readInsightInputs } from './rows'
import { type InsightView, insightViews, ridingOn } from './view'

/**
 * Every open Insight in words, oldest first. Insights show only where the
 * Coach does, since asking it is half of what one offers.
 */
export const useInsightViews = (): InsightView[] => {
  const inputs = useLiveQuery(readInsightInputs, INSIGHT_TABLES)
  const today = useToday()
  const coachOn = useCoachTabOn()
  return coachOn ? insightViews(inputs, today) : []
}

/** The Insights riding on a waiting Proposal of either kind, by that Proposal's ID. */
export const useRidingInsights = () => ridingOn(useInsightViews())

/** The Insights that stand alone, with no waiting Proposal to ride on. */
export const useStandingInsights = () =>
  useInsightViews().filter(({ opens }) => opens === undefined)

export const openInsight = (id: string) => router.push(`/insight/${id}`)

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
