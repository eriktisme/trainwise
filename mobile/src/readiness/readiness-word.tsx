import { router } from 'expo-router'
import { Pressable, View } from 'react-native'

import type { AppleHealthState } from '@/apple-health/apple-health'
import { formatLongDay } from '@/format/format'
import { useLiveQuery } from '@/db/live-query'
import { useTodayPlanned } from '@/home/today-plan'
import { dayOf } from '@/plan/days'
import { Icon } from '@/ui/icon'
import { Text } from '@/ui/text'

import {
  describeReadiness,
  readinessDay,
  shownToday,
  type TodayPlanned,
} from './describe'
import { READINESS_TABLES, readReadiness, type ReadinessRow } from './rows'

const capitalised = (text: string) =>
  `${text[0]?.toUpperCase() ?? ''}${text.slice(1)}`

/** Apple Health on an iPhone, off or on, for a card with no wellness to lead to; undefined where there is none. */
export type HealthLead = 'off' | 'on' | undefined

export const healthOf = (status: AppleHealthState['status']): HealthLead =>
  status === 'unavailable' ? undefined : status === 'on' ? 'on' : 'off'

/** What Readiness with no wellness at all says to do, with Apple Health where the phone has it. */
export const wellnessAdvice = (health: HealthLead): string =>
  health === 'on'
    ? 'Apple Health is on, but nothing from it has reached TrainWise yet. Wear your watch overnight, or let it share wellness with Intervals.icu.'
    : `Wear your watch overnight and let it share wellness with Intervals.icu${health === 'off' ? ', or turn on Apple Health' : ''}.`

/**
 * Home's date line, "Thursday 17 December · Ready ›", whose Readiness word
 * opens the Readiness screen. One from an earlier day says whose day it is
 * and stays grey, never read as today's.
 */
export function HomeDateLine({ today }: { readonly today: Date }) {
  return (
    <DateLine
      today={today}
      readiness={useLiveQuery(readReadiness, READINESS_TABLES)}
      planned={useTodayPlanned(dayOf(today))}
    />
  )
}

/** The date line itself, from the Readiness on the phone, or the date alone with none. */
export function DateLine({
  today,
  readiness,
  planned,
}: {
  readonly today: Date
  readonly readiness: ReadinessRow | undefined
  /** What today holds in the plan, which the Readiness is judged against. */
  readonly planned: TodayPlanned
}) {
  const day = dayOf(today)
  const date = formatLongDay(today)
  if (readiness === undefined)
    return (
      <Text testID="home-date" variant="caption">
        {date}
      </Text>
    )
  const view = describeReadiness(
    readiness,
    shownToday(readiness.day, day),
    planned
  )
  const earlier = readiness.day < day
  const word =
    view.kind !== 'judged'
      ? 'Readiness'
      : earlier
        ? `${capitalised(readinessDay(readiness.day, day))}: ${view.word.toLowerCase()}`
        : view.word
  const strong = view.kind === 'judged' && !earlier
  return (
    <Pressable
      testID="home-readiness"
      accessibilityRole="button"
      accessibilityLabel={`${date}. ${view.kind === 'judged' ? `Readiness, ${word}` : word}`}
      accessibilityHint="Opens Readiness, part by part"
      onPress={() => router.push('/readiness')}
      // The line stays as tall as its words, and the tap reaches past them.
      hitSlop={12}
      className="flex-row flex-wrap items-center gap-x-1.5 self-start active:opacity-70"
    >
      <Text testID="home-date" variant="caption">
        {`${date} ·`}
      </Text>
      <View className="flex-row items-center gap-1">
        {view.kind === 'judged' ? (
          <Icon
            name={view.judgement}
            size={16}
            line="caption"
            colorClassName={strong ? 'accent-foreground' : 'accent-muted'}
          />
        ) : null}
        <Text
          testID="home-readiness-word"
          variant="caption"
          tone={strong ? 'foreground' : 'muted'}
          className="font-semibold"
        >
          {word}
        </Text>
        <Icon
          name="forward"
          size={14}
          line="caption"
          colorClassName="accent-muted"
        />
      </View>
    </Pressable>
  )
}
