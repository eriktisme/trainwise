import { View } from 'react-native'

import { AskLater } from '@/insights/insight-sheet'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { Text } from '@/ui/text'

import type { JudgedWords, WorkOn } from './what-to-work-on'

/** One Goal Event's part of What to work on, with its name, when and Priority above it. */
export interface GoalEventWork {
  readonly id: string
  readonly name: string
  /** "Sun 11 Apr · A race · 16 weeks to go". */
  readonly when: string
  /** Undefined while the Goal Event has no judgement yet, such as before its first Forecast. */
  readonly work: WorkOn | undefined
}

const sentence = (body: string) => `${body}.`

function GoingWell({ point }: { readonly point: JudgedWords }) {
  return (
    <View
      testID="going-well"
      accessible
      accessibilityLabel={`Going well: ${point.title}. ${sentence(point.body)}`}
      className="gap-1 py-3"
    >
      <View className="flex-row items-start gap-1.5">
        <Icon
          name="celebrate"
          size={16}
          line="label"
          colorClassName="accent-positive"
        />
        <Text variant="label" tone="positive">
          Going well
        </Text>
      </View>
      <Text className="font-semibold">{point.title}</Text>
      <Text className="tabular-nums">{sentence(point.body)}</Text>
    </View>
  )
}

function HoldsBack({
  limiter,
}: {
  readonly limiter: JudgedWords & { readonly help?: string }
}) {
  return (
    <View
      testID="holds-back"
      accessible
      accessibilityLabel={[
        `Holds you back most: ${limiter.title}.`,
        sentence(limiter.body),
        limiter.help,
      ]
        .filter((part) => part !== undefined)
        .join(' ')}
      className="gap-1 py-3"
    >
      <Text variant="label" tone="muted">
        Holds you back most
      </Text>
      <Text className="font-semibold">{limiter.title}</Text>
      <Text className="tabular-nums">{sentence(limiter.body)}</Text>
      {limiter.help === undefined ? null : (
        <Text variant="caption" className="tabular-nums">
          {limiter.help}
        </Text>
      )}
    </View>
  )
}

function NotJudged({ words }: { readonly words: string }) {
  return (
    <View
      testID="not-judged"
      accessible
      accessibilityLabel={`Not judged yet. ${words}`}
      className="gap-1 py-3"
    >
      <View className="flex-row items-start gap-1.5">
        <Icon
          name="clock"
          size={16}
          line="label"
          colorClassName="accent-muted"
        />
        <Text variant="label" tone="muted">
          Not judged yet
        </Text>
      </View>
      <Text className="tabular-nums">{words}</Text>
    </View>
  )
}

/**
 * A Goal Event's Strong Point under "Going well", in the positive tone Wins
 * use, and its Limiter under "Holds you back most", in plain text with what
 * would help, then a way to ask the Coach about it; or what judging waits
 * for. With no Limiter only the Strong Point shows.
 */
export function GoalEventWorkView({
  event,
  onAsk,
  askLater,
}: {
  readonly event: GoalEventWork
  /** Undefined when there is nothing to ask about, such as with no Limiter. */
  readonly onAsk: (() => unknown) | undefined
  /** When the Coach can answer again, while it cannot now. */
  readonly askLater: string | undefined
}) {
  const { work } = event
  const strong = work?.kind === 'judged' ? work.strongPoint : undefined
  const limiter = work?.kind === 'judged' ? work.limiter : undefined
  return (
    <View testID={`work-on-${event.name}`} className="gap-1">
      <View className="gap-0.5">
        <Text variant="heading" accessibilityRole="header">
          {event.name}
        </Text>
        <Text variant="caption" tone="foreground">
          {event.when}
        </Text>
      </View>
      {work === undefined || work.kind === 'waiting' ? (
        <NotJudged
          words={
            work?.words ??
            'Judged once this goal event has a forecast, which comes with a later update.'
          }
        />
      ) : (
        <View>
          {strong === undefined ? null : (
            <View
              className={limiter === undefined ? '' : 'border-b border-border'}
            >
              <GoingWell point={strong} />
            </View>
          )}
          {limiter === undefined ? null : <HoldsBack limiter={limiter} />}
        </View>
      )}
      {onAsk === undefined ? null : (
        <View className="pt-1">
          {askLater === undefined ? (
            <Button
              testID={`ask-about-${event.name}`}
              variant="outline"
              label="Ask the Coach about this"
              onPress={onAsk}
            />
          ) : (
            <AskLater when={askLater} label="Ask the Coach about this" />
          )}
        </View>
      )}
    </View>
  )
}
