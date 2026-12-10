import { router } from 'expo-router'
import { Text as NativeText, Pressable, View } from 'react-native'

import { useLiveQuery } from '@/db/live-query'
import { dayOf } from '@/plan/days'
import { useReadinessOn } from '@/tabs/dev-settings'
import { Icon } from '@/ui/icon'
import { Text } from '@/ui/text'

import {
  describeReadiness,
  type PartView,
  readinessDay,
  type ReadinessView,
} from './describe'
import { READINESS_TABLES, readReadiness, type ReadinessRow } from './rows'

/** Today's Readiness on Home, above today's Workout, once its Stage is on. */
export function HomeReadiness({ today }: { readonly today: Date }) {
  const on = useReadinessOn()
  const readiness = useLiveQuery(readReadiness, READINESS_TABLES)
  if (!on || readiness === undefined) return null
  return <ReadinessCard readiness={readiness} today={dayOf(today)} />
}

const capitalised = (text: string) =>
  `${text[0]?.toUpperCase() ?? ''}${text.slice(1)}`

function PartBrief({ part }: { readonly part: PartView }) {
  const tone = part.against ? 'text-caution font-semibold' : 'text-muted'
  return (
    <View className="min-w-28 flex-1">
      <NativeText className="font-sans text-sm font-medium text-foreground">
        {part.name}
      </NativeText>
      <View className="flex-row items-center gap-0.5">
        {part.arrow === undefined ? null : (
          <Icon
            name={part.arrow}
            className="size-3.5"
            colorClassName={part.against ? 'accent-caution' : 'accent-muted'}
          />
        )}
        <NativeText className={`font-sans text-sm ${tone}`}>
          {part.brief}
        </NativeText>
      </View>
    </View>
  )
}

const lead = (view: ReadinessView, earlier: boolean) => {
  if (view.kind === 'needs-wellness')
    return {
      title: 'Readiness needs your sleep, resting heart rate or HRV',
      body: 'Wear your watch overnight and let it share wellness with Intervals.icu. After two weeks, TrainWise can say each morning how ready you are.',
    }
  if (view.kind === 'too-little')
    return {
      title: 'Too little to judge yet',
      body:
        view.moreDays === undefined
          ? 'Nothing was measured this morning against your usual range, so today is not judged.'
          : `Your watch sends sleep, resting heart rate and HRV. TrainWise needs ${view.moreDays === 1 ? '1 more day' : `${view.moreDays} more days`} of them to know what is usual for you.`,
    }
  return {
    title: view.word,
    body: earlier
      ? 'Today’s Readiness comes with the next update.'
      : [view.means, view.reasons[0]].filter(Boolean).join(' '),
  }
}

/**
 * The Home card: the judgement as a word with its shape, what to do and
 * why, and each part in a word, leading to the Readiness screen. One from an
 * earlier day says whose day it is and stays grey, never read as today's.
 */
export function ReadinessCard({
  readiness,
  today,
}: {
  readonly readiness: ReadinessRow
  readonly today: string
}) {
  const view = describeReadiness(readiness, today)
  const earlier = readiness.day !== today
  const day = readinessDay(readiness.day, today)
  const { title, body } = lead(view, earlier)
  const heading =
    view.kind === 'judged' && earlier
      ? `${capitalised(day)}: ${title.toLowerCase()}`
      : title
  const needs = view.kind === 'needs-wellness'
  const link = needs
    ? 'Wellness in Intervals.icu'
    : earlier
      ? `${capitalised(day)}’s parts`
      : view.kind === 'judged'
        ? 'Why'
        : 'What it has so far'
  const parts =
    view.kind === 'judged' && !earlier
      ? view.parts.map((part) => `${part.name}, ${part.brief}`).join('. ')
      : ''
  return (
    <Pressable
      testID="home-readiness"
      accessibilityRole="button"
      accessibilityLabel={[`Readiness, ${day}`, heading, body, parts]
        .filter(Boolean)
        .join('. ')}
      accessibilityHint={
        needs
          ? 'Opens Intervals.icu in TrainWise'
          : 'Opens Readiness, part by part'
      }
      onPress={() => router.push(needs ? '/intervals' : '/readiness')}
      className="gap-3 rounded-2xl border border-border p-4 active:opacity-70"
    >
      <Text variant="caption">
        {needs ? 'Readiness' : `Readiness · ${day}`}
      </Text>
      <View className="gap-1">
        {view.kind === 'judged' ? (
          <View className="flex-row items-center gap-2">
            <Icon
              name={view.judgement}
              className="size-6"
              colorClassName={earlier ? 'accent-muted' : 'accent-foreground'}
            />
            <NativeText
              testID="home-readiness-word"
              className={`flex-1 font-sans font-bold ${earlier ? 'text-lg text-muted' : 'text-2xl text-foreground'}`}
            >
              {heading}
            </NativeText>
          </View>
        ) : (
          <NativeText className="font-sans text-lg font-semibold text-foreground">
            {heading}
          </NativeText>
        )}
        <Text
          tone={view.kind === 'judged' && !earlier ? 'foreground' : 'muted'}
        >
          {body}
        </Text>
      </View>
      {view.kind === 'judged' && !earlier ? (
        <View className="flex-row flex-wrap gap-x-3 gap-y-2">
          {view.parts.map((part) => (
            <PartBrief key={part.part} part={part} />
          ))}
        </View>
      ) : null}
      <View className="min-h-11 flex-row items-center gap-1">
        <NativeText className="font-sans text-md font-semibold text-accent">
          {link}
        </NativeText>
        <Icon
          name="forward"
          className="size-4"
          colorClassName="accent-accent"
        />
      </View>
    </Pressable>
  )
}
