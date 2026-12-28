import { type Href, router } from 'expo-router'
import { startTransition, useActionState } from 'react'
import {
  Text as NativeText,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { startConversation } from '@/coach/ask'
import { type CoachStatus, useCoachStatus } from '@/coach/status'
import { useDatabase } from '@/db/context'
import { formatLongDay } from '@/format/format'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

import { dismissInsight, useInsightViews } from './insights'
import type { InsightView } from './view'

const close = () => {
  if (router.canGoBack()) router.back()
  else router.replace('/')
}

// Closes the sheet first, so the screen it opens is not stacked under it.
const closeThen = (route: Href) => {
  close()
  router.push(route)
}

const dayOfMonth = (day: string) => {
  const [year = 1970, month = 1, date = 1] = day.split('-').map(Number)
  return new Date(year, month - 1, date)
}

/** When the Coach can answer again, said beside the button it holds back. */
export const whenAsking = (status: CoachStatus): string | undefined =>
  status.kind === 'ended'
    ? 'Subscribe again to ask the Coach.'
    : status.kind === 'off'
      ? 'Turn the Coach on in Privacy to ask it.'
      : status.kind === 'offline'
        ? 'The Coach can answer once you are back online.'
        : status.kind === 'paused'
          ? `The Coach answers again on ${formatLongDay(dayOfMonth(status.until))}.`
          : undefined

// An outline button that cannot be pressed yet, so the way to ask stays where it will be.
export function AskLater({
  when,
  label = 'Ask the Coach about it',
}: {
  readonly when: string
  readonly label?: string
}) {
  return (
    <View className="gap-1">
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: true }}
        accessibilityHint={when}
        className="min-h-11 items-center justify-center rounded-lg border border-border px-4 py-2"
      >
        <NativeText className="text-center font-sans text-md font-medium text-muted">
          {label}
        </NativeText>
      </View>
      <Text variant="caption">{when}</Text>
    </View>
  )
}

/** The two or three numbers something rests on, each above its label. */
export function Stats({ stats }: { readonly stats: InsightView['stats'] }) {
  return (
    // At the accessibility text sizes each number takes the sheet's width, so no word breaks beside another.
    <Stacking>
      {(stacked) => (
        <View
          className={stacked ? 'gap-3' : 'flex-row flex-wrap gap-x-6 gap-y-3'}
        >
          {stats.map(({ value, label }) => (
            <View
              key={label}
              accessible
              accessibilityLabel={`${label}: ${value}`}
              className="gap-0.5"
            >
              <NativeText className="font-sans text-xl font-semibold text-foreground tabular-nums">
                {value}
              </NativeText>
              <NativeText className="font-sans text-xs text-muted">
                {label}
              </NativeText>
            </View>
          ))}
        </View>
      )}
    </Stacking>
  )
}

/**
 * One Insight in a sheet: what TrainWise noticed, the numbers behind it,
 * where it was noticed from, and the one next step, opening what it
 * suggests or asking the Coach about it. Dismissing it takes it off every
 * phone, so it is a step of its own at the end, in words.
 */
export function InsightSheet({ id }: { readonly id: string }) {
  const db = useDatabase()
  const held = useInsightViews().find((each) => each.id === id)
  // Kept while the sheet closes, so it never reads as passed on its way out.
  const [dismissed, keep] = useActionState(
    (_: InsightView | undefined, view: InsightView) => view,
    undefined
  )
  const insight = held ?? dismissed
  const status = useCoachStatus()
  const { height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()

  if (insight === undefined)
    return (
      <View testID="insight-gone" className="gap-4 bg-sheet px-4 pt-6 pb-4">
        <Text variant="heading">This has passed</Text>
        <Text>
          What TrainWise noticed no longer holds, or you dismissed it, so there
          is nothing more to see.
        </Text>
        <Button label="Done" onPress={close} />
      </View>
    )

  const ask = () => {
    const { conversationId } = startConversation(db, insight.question)
    closeThen(`/conversation/${conversationId}`)
  }
  const dismiss = () => {
    startTransition(() => keep(insight))
    dismissInsight(db, insight.id)
    close()
  }
  return (
    // A sheet that fits its content stops at the status bar, so at the largest text sizes it scrolls.
    <ScrollView
      testID="insight-sheet"
      style={{ maxHeight: height - top }}
      contentContainerClassName="gap-4 bg-sheet px-4 pt-6 pb-4"
    >
      <InsightDetail
        insight={insight}
        status={status}
        onOpen={closeThen}
        onAsk={ask}
        onDismiss={dismiss}
      />
    </ScrollView>
  )
}

/** One Insight's words, numbers and next steps, as its sheet and the gallery show them, in a parent that spaces them. */
export function InsightDetail({
  insight,
  status,
  onOpen,
  onAsk,
  onDismiss,
}: {
  readonly insight: InsightView
  readonly status: CoachStatus
  readonly onOpen: (route: Href) => void
  readonly onAsk: () => void
  readonly onDismiss: () => void
}) {
  const when = whenAsking(status)
  const { opens } = insight
  return (
    <>
      {insight.win ? (
        // Good news reaches the sheet's edges, which the sheet itself rounds.
        <View className="-mx-4 -mt-6 flex-row items-start gap-2 bg-positive-soft px-4 pt-6 pb-3">
          <Icon
            name="celebrate"
            size={20}
            line="label"
            colorClassName="accent-positive"
          />
          <Text variant="label" tone="positive" className="flex-1">
            {insight.noticed}
          </Text>
        </View>
      ) : (
        <View className="flex-row items-start gap-2">
          <Icon
            name={insight.icon}
            size={18}
            line="caption"
            colorClassName="accent-muted"
          />
          <Text variant="caption" className="flex-1">
            {insight.noticed}
          </Text>
        </View>
      )}
      <View className="gap-1">
        <Text variant="heading" accessibilityRole="header">
          {insight.title}
        </Text>
        <Text>{insight.body}</Text>
      </View>
      <Stats stats={insight.stats} />
      <Text variant="caption">{insight.why}</Text>
      {insight.gone === undefined ? null : (
        <Text
          testID="insight-suggestion-gone"
          variant="caption"
          tone="foreground"
        >
          {insight.gone}
        </Text>
      )}
      <View className="gap-2">
        {opens === undefined ? null : (
          <Button
            testID="insight-open"
            label={opens.label}
            onPress={() => onOpen(opens.route)}
          />
        )}
        {when !== undefined ? (
          <AskLater when={when} />
        ) : (
          <Button
            testID="insight-ask"
            variant={opens === undefined ? 'filled' : 'outline'}
            label="Ask the Coach about it"
            onPress={onAsk}
          />
        )}
      </View>
      <View className="gap-0.5">
        <Button
          testID="insight-dismiss"
          variant="plain"
          label="Dismiss"
          hint="Takes it off every phone of yours"
          onPress={onDismiss}
        />
        <Text variant="caption">
          It stays dismissed on your other phones too.
        </Text>
      </View>
    </>
  )
}
