import { router, useLocalSearchParams } from 'expo-router'
import { Pressable, Text as NativeText, View } from 'react-native'

import { keepTogether } from '@/format/format'
import { comparePhase } from '@/plan/draft-compare'
import { ApproveFooter, NoDraft, Was } from '@/plan/draft-parts'
import { usePlans } from '@/plan/use-plans'
import { WeekBars } from '@/plan/week-bars'
import { Icon } from '@/ui/icon'
import { Screen } from '@/ui/screen'
import { Text } from '@/ui/text'

/** One Phase of the Draft week by week against the current plan, each changed Week opening its days. */
export default function DraftPhaseScreen() {
  const { index } = useLocalSearchParams<{ index: string }>()
  const { current, draft, today } = usePlans()
  const phase =
    current === undefined || draft === undefined
      ? undefined
      : comparePhase(current, draft, Number(index), today)
  if (phase === undefined) return <NoDraft title="The new draft" />

  return (
    <Screen
      title={`${phase.name}, in the draft`}
      back="The new draft"
      backTo="/draft"
      footer={<ApproveFooter />}
    >
      <View testID="draft-phase" className="-mt-2 gap-0.5">
        <Text variant="caption" tone="foreground">
          {keepTogether(phase.now)}
        </Text>
        <Was text={keepTogether(phase.was)} />
      </View>
      <View className="gap-3 rounded-2xl bg-surface p-4">
        <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <Text variant="label">Hours each week</Text>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="flex-row gap-3"
          >
            <View className="flex-row items-center gap-1.5">
              <View className="size-2.5 rounded-sm bg-accent" />
              <NativeText className="font-sans text-xs text-muted">
                Changes
              </NativeText>
            </View>
            <View className="flex-row items-center gap-1.5">
              <View className="size-2.5 rounded-sm border border-dashed border-muted" />
              <NativeText className="font-sans text-xs text-muted">
                Now
              </NativeText>
            </View>
          </View>
        </View>
        <WeekBars
          label={`Hours each week in the draft: ${phase.weeks
            .map((week) =>
              week.was === '' ? week.hours : `${week.hours}, ${week.was}`
            )
            .join('; ')}.`}
          bars={phase.weeks.map((week, at) => ({
            key: week.startsOn,
            label: String(at + 1),
            minutes: week.minutes,
            was: week.wasMinutes ?? { run: 0, ride: 0, other: 0 },
            mark: week.changed ? 'changed' : 'plain',
          }))}
        />
      </View>
      <View>
        {phase.weeks.map((week) => (
          <Pressable
            key={week.startsOn}
            testID={week.changed ? 'draft-week-changed' : 'draft-week-same'}
            accessibilityRole="button"
            accessibilityLabel={[
              week.name,
              week.dates,
              week.hours,
              week.was,
              week.note,
            ]
              .filter((part) => part !== '')
              .join('. ')}
            accessibilityHint="Shows its days, before and after"
            onPress={() =>
              router.push({
                pathname: '/draft/week/[monday]',
                params: { monday: week.startsOn, from: phase.name },
              })
            }
            className={`min-h-11 flex-row items-center gap-2.5 border-b border-border py-2.5 active:opacity-70 ${week.changed ? '' : 'opacity-60'}`}
          >
            <View
              className={`size-2 rounded-full ${week.changed ? 'bg-accent' : ''}`}
            />
            <View className="flex-1 gap-0.5">
              <View className="flex-row flex-wrap items-baseline gap-x-2">
                <Text className="font-semibold">{week.name}</Text>
                <Text variant="caption">{week.dates}</Text>
              </View>
              <Text
                variant="caption"
                tone={week.changed ? 'foreground' : 'muted'}
              >
                {week.note}
              </Text>
            </View>
            <View className="items-end">
              <Text className="font-semibold">{keepTogether(week.hours)}</Text>
              <Was text={keepTogether(week.was)} />
            </View>
            <Icon name="forward" size={16} colorClassName="accent-muted" />
          </Pressable>
        ))}
      </View>
    </Screen>
  )
}
