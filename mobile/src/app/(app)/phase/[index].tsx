import { router, useLocalSearchParams } from 'expo-router'
import { Pressable, Text as NativeText, View } from 'react-native'

import { keepTogether } from '@/format/format'
import { phaseDetail } from '@/plan/phase-detail'
import { usePlans } from '@/plan/use-plans'
import { seasonSpanOf } from '@/plan/week'
import { WeekBars } from '@/plan/week-bars'
import { Icon } from '@/ui/icon'
import { Screen } from '@/ui/screen'
import { Stacking } from '@/ui/stacking'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/text'

const NOTE_TONES = {
  past: 'text-muted',
  now: 'text-accent',
  ahead: 'text-muted',
}

/** One Phase of the plan week by week, each Week opening over it, read from the phone so it opens offline. */
export default function PhaseScreen() {
  const { index } = useLocalSearchParams<{ index: string }>()
  const { current, draft, today, done, trained } = usePlans()
  // Before a first approval the Draft is the plan the Season view shows.
  const plan = current ?? draft
  const detail =
    plan === undefined
      ? undefined
      : phaseDetail(plan.phases, Number(index), {
          today,
          done,
          trained,
          season: seasonSpanOf(plan),
        })

  if (detail === undefined)
    return (
      <Screen title="Phase" back="Plan" backTo="/plan">
        <EmptyState
          title="This phase is no longer in your plan"
          message="Your plan changed since it opened. The Plan tab shows your season as it is."
        />
      </Screen>
    )

  return (
    <Screen
      title={detail.name}
      eyebrow={detail.dates}
      back="Plan"
      backTo="/plan"
    >
      <View testID="phase-detail" className="-mt-2 gap-3">
        <Text variant="caption">{keepTogether(detail.facts)}</Text>
        {detail.purpose === '' ? null : <Text>{detail.purpose}</Text>}
        {detail.here === undefined ? null : (
          <View className="self-start rounded-full bg-accent px-2 py-0.5">
            <NativeText className="font-sans text-xs font-semibold text-accent-foreground">
              {`You are here · week ${detail.here.week} of ${detail.here.of}`}
            </NativeText>
          </View>
        )}
      </View>
      <View className="gap-3 rounded-2xl bg-surface p-4">
        <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <Text variant="label">Hours each week</Text>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="shrink flex-row flex-wrap gap-x-3 gap-y-1"
          >
            {[
              ['bg-run', 'Run'] as const,
              ['bg-ride', 'Ride'] as const,
              // The grey the bars stack strength and mobility in, named only when a Week has some.
              ...(detail.weeks.some((week) => week.minutes.other > 0)
                ? [['bg-muted', 'Other'] as const]
                : []),
            ].map(([fill, name]) => (
              <View key={name} className="flex-row items-center gap-1.5">
                <View className={`size-2.5 rounded-sm ${fill}`} />
                <NativeText className="font-sans text-xs text-muted">
                  {name}
                </NativeText>
              </View>
            ))}
          </View>
        </View>
        <WeekBars
          label={`Hours each week: ${detail.weeks.map((week) => week.hours).join(', ')}.${detail.here === undefined ? '' : ` Week ${detail.here.week} is this week.`}`}
          bars={detail.weeks.map((week, at) => ({
            key: week.startsOn,
            label: String(at + 1),
            minutes: week.minutes,
            mark:
              week.when === 'now'
                ? 'now'
                : week.when === 'past'
                  ? 'past'
                  : 'plain',
          }))}
        />
        {detail.longest === '' ? null : (
          <Text variant="caption" tone="foreground">
            {keepTogether(detail.longest)}
          </Text>
        )}
      </View>
      <View className="gap-1">
        <Text variant="heading">Weeks</Text>
        <View>
          {detail.weeks.map((week) => (
            <Stacking key={week.startsOn}>
              {(stacked) => (
                <Pressable
                  testID={week.when === 'now' ? 'phase-week-now' : 'phase-week'}
                  accessibilityRole="button"
                  accessibilityLabel={`${week.name}, ${week.dates}, ${week.hours}. ${week.note}`}
                  accessibilityHint="Opens the week"
                  onPress={() =>
                    router.push({
                      pathname: '/week/[monday]',
                      params: { monday: week.startsOn, from: detail.name },
                    })
                  }
                  className={`-mx-3 min-h-11 flex-row items-center gap-3 rounded-xl px-3 py-2.5 active:opacity-70 ${week.when === 'now' ? 'bg-accent-soft' : ''}`}
                >
                  <View className="flex-1 gap-0.5">
                    <View className="flex-row flex-wrap items-baseline gap-x-2">
                      <Text className="font-semibold">{week.name}</Text>
                      <Text variant="caption">{week.dates}</Text>
                    </View>
                    <NativeText
                      className={`font-sans text-sm ${NOTE_TONES[week.when]}`}
                    >
                      {keepTogether(week.note)}
                    </NativeText>
                    {/* Beside the dates at the accessibility text sizes, the hours would break a month's name mid-word. */}
                    {stacked ? (
                      <Text className="font-semibold">
                        {keepTogether(week.hours)}
                      </Text>
                    ) : null}
                  </View>
                  {stacked ? null : (
                    <Text className="font-semibold">
                      {keepTogether(week.hours)}
                    </Text>
                  )}
                  <Icon
                    name="forward"
                    size={16}
                    colorClassName="accent-muted"
                  />
                </Pressable>
              )}
            </Stacking>
          ))}
        </View>
      </View>
      {detail.next === undefined ? null : (
        <Pressable
          testID="next-phase"
          accessibilityRole="button"
          onPress={() => {
            if (detail.next !== undefined)
              router.replace(`/phase/${detail.next.index}`)
          }}
          className="min-h-11 flex-row items-center justify-between gap-2 border-t border-border pt-3 active:opacity-70"
        >
          <NativeText className="flex-1 font-sans text-base font-semibold text-accent">
            {detail.next.line}
          </NativeText>
          <Icon name="forward" size={16} colorClassName="accent-accent" />
        </Pressable>
      )}
    </Screen>
  )
}
