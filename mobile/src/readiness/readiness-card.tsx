import { router } from 'expo-router'
import type { ReactNode } from 'react'
import { Text as NativeText, Pressable, View } from 'react-native'

import { useAppleHealth } from '@/apple-health/apple-health'
import { useLiveQuery } from '@/db/live-query'
import { dayOf } from '@/plan/days'
import { useReadinessOn } from '@/tabs/dev-settings'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

import { CHECK_IN_TABLES, checkInToday, readCheckIn } from './check-in'
import { HomeCheckIn } from './check-in-card'
import {
  describeReadiness,
  morningOf,
  readinessDay,
  type ReadinessView,
  shownToday,
} from './describe'
import { READINESS_TABLES, readReadiness, type ReadinessRow } from './rows'

/** Today's Readiness on Home, above today's Workout, once its Stage is on. */
export function HomeReadiness({ today }: { readonly today: Date }) {
  const on = useReadinessOn()
  const health = useAppleHealth().state.status
  const readiness = useLiveQuery(readReadiness, READINESS_TABLES)
  const checkIn = checkInToday(
    useLiveQuery(readCheckIn, CHECK_IN_TABLES),
    dayOf(today)
  )
  if (!on || readiness === undefined) return null
  return (
    <ReadinessCard
      readiness={readiness}
      today={shownToday(readiness.day, dayOf(today))}
      offerHealth={health === 'not asked' || health === 'off'}
    >
      {checkIn === undefined ? null : (
        <HomeCheckIn key={checkIn.day} checkIn={checkIn} />
      )}
    </ReadinessCard>
  )
}

const capitalised = (text: string) =>
  `${text[0]?.toUpperCase() ?? ''}${text.slice(1)}`

function PartBrief({
  part,
}: {
  readonly part: {
    readonly name: string
    readonly brief: string
    readonly against?: boolean
    readonly arrow?: 'up' | 'down'
  }
}) {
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
            size={14}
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

const lead = (
  view: ReadinessView,
  earlier: boolean,
  morning: string,
  offerHealth: boolean
) => {
  if (view.kind === 'needs-wellness')
    return {
      title: 'Readiness needs your sleep, resting heart rate or HRV',
      body: `Wear your watch overnight and let it share wellness with Intervals.icu${offerHealth ? ', or turn on Apple Health' : ''}. After two weeks, TrainWise can say each morning how ready you are.`,
    }
  if (view.kind === 'too-little')
    return {
      title: 'Too little to judge yet',
      body:
        view.moreDays === undefined
          ? `Nothing was measured ${morning} against your usual range, so the day is not judged.`
          : `Your watch sends ${view.sends}. TrainWise needs ${view.moreDays === 1 ? '1 more day' : `${view.moreDays} more days`} of them to know what is usual for you.`,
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
  offerHealth = false,
  children,
}: {
  readonly readiness: ReadinessRow
  readonly today: string
  /** Whether Apple Health could bring the wellness Readiness lacks, on an iPhone where it is not on. */
  readonly offerHealth?: boolean
  /** Today's Check-in, below the parts it may change. */
  readonly children?: ReactNode
}) {
  const view = describeReadiness(readiness, today)
  const earlier = readiness.day < today
  const day = readinessDay(readiness.day, today)
  const { title, body } = lead(
    view,
    earlier,
    morningOf(readiness.day, today),
    offerHealth
  )
  const heading =
    view.kind === 'judged' && earlier
      ? `${capitalised(day)}: ${title.toLowerCase()}`
      : title
  const needs = view.kind === 'needs-wellness'
  const toHealth = needs && offerHealth
  const link = toHealth
    ? 'Turn on Apple Health'
    : needs
      ? 'Wellness in Intervals.icu'
      : earlier
        ? `${capitalised(day)}’s parts`
        : view.kind === 'judged'
          ? 'Why'
          : 'What it has so far'
  const briefs =
    view.kind === 'judged' && !earlier
      ? [
          ...view.parts,
          ...view.answers.map(({ name, brief, counted }) => ({
            name,
            brief: counted ? `${brief}, counts` : brief,
            against: counted,
            arrow: undefined,
          })),
        ]
      : []
  const parts = briefs
    .map(({ name, brief, against }) =>
      against
        ? `${name}, ${brief.replace(', counts', '')}, counts against the day`
        : `${name}, ${brief}`
    )
    .join('. ')
  return (
    <View className="rounded-2xl border border-border">
      <Pressable
        testID="home-readiness"
        accessibilityRole="button"
        accessibilityLabel={[`Readiness, ${day}`, heading, body, parts]
          .filter(Boolean)
          .map((line) => line.replace(/\.$/, ''))
          .join('. ')}
        accessibilityHint={
          toHealth
            ? 'Opens Apple Health in TrainWise'
            : needs
              ? 'Opens Intervals.icu in TrainWise'
              : 'Opens Readiness, part by part'
        }
        onPress={() =>
          router.push(
            toHealth ? '/apple-health' : needs ? '/intervals' : '/readiness'
          )
        }
        className="gap-3 rounded-2xl p-4 active:opacity-70"
      >
        <Text variant="caption">
          {needs ? 'Readiness' : `Readiness · ${day}`}
        </Text>
        <View className="gap-1">
          {view.kind === 'judged' ? (
            <View className="flex-row items-center gap-2">
              <Icon
                name={view.judgement}
                size={24}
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
          // At the accessibility text sizes each part takes the card's width, so no word breaks beside another.
          <Stacking>
            {(stacked) => (
              <View
                className={
                  stacked ? 'gap-2' : 'flex-row flex-wrap gap-x-3 gap-y-2'
                }
              >
                {briefs.map((part) => (
                  <PartBrief key={part.name} part={part} />
                ))}
              </View>
            )}
          </Stacking>
        ) : null}
        <View className="min-h-11 flex-row items-center gap-1">
          <NativeText className="font-sans text-md font-semibold text-accent">
            {link}
          </NativeText>
          <Icon name="forward" size={16} colorClassName="accent-accent" />
        </View>
      </Pressable>
      {children == null ? null : (
        <View className="mx-4 border-t border-border pt-4 pb-1">
          {children}
        </View>
      )}
    </View>
  )
}
