import { router } from 'expo-router'
import type { ReactNode } from 'react'
import { Text as NativeText, Pressable, View } from 'react-native'

import {
  type AppleHealthState,
  useAppleHealth,
} from '@/apple-health/apple-health'
import { useLiveQuery } from '@/db/live-query'
import { useTodayPlanned } from '@/home/today-plan'
import { dayOf } from '@/plan/days'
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
  type TodayPlanned,
  workedOutLine,
} from './describe'
import { READINESS_TABLES, readReadiness, type ReadinessRow } from './rows'

/** Today's Readiness on Home, above today's Workout. */
export function HomeReadiness({ today }: { readonly today: Date }) {
  const status = useAppleHealth().state.status
  const readiness = useLiveQuery(readReadiness, READINESS_TABLES)
  const checkIn = checkInToday(
    useLiveQuery(readCheckIn, CHECK_IN_TABLES),
    dayOf(today)
  )
  const planned = useTodayPlanned(dayOf(today))
  if (readiness === undefined) return null
  return (
    <ReadinessCard
      readiness={readiness}
      today={shownToday(readiness.day, dayOf(today))}
      planned={planned}
      health={healthOf(status)}
    >
      {checkIn === undefined ? null : (
        <HomeCheckIn key={checkIn.day} checkIn={checkIn} />
      )}
    </ReadinessCard>
  )
}

const capitalised = (text: string) =>
  `${text[0]?.toUpperCase() ?? ''}${text.slice(1)}`

const lowerFirst = (text: string) =>
  `${text[0]?.toLowerCase() ?? ''}${text.slice(1)}`

// No arrow beside the word: "shorter" or "lower" already says which way, and an arrow would push only some values in from the column's edge.
function PartBrief({
  part,
}: {
  readonly part: {
    readonly name: string
    readonly brief: string
    readonly against?: boolean
  }
}) {
  const tone = part.against ? 'text-caution font-semibold' : 'text-muted'
  return (
    <View className="min-w-28 flex-1">
      <NativeText className="font-sans text-sm font-medium text-foreground">
        {part.name}
      </NativeText>
      <NativeText className={`font-sans text-sm ${tone}`}>
        {part.brief}
      </NativeText>
    </View>
  )
}

/** Apple Health on an iPhone, off or on, for a card with no wellness to lead to; undefined where there is none. */
export type HealthLead = 'off' | 'on' | undefined

export const healthOf = (status: AppleHealthState['status']): HealthLead =>
  status === 'unavailable' ? undefined : status === 'on' ? 'on' : 'off'

/** What Readiness with no wellness at all says to do, with Apple Health where the phone has it. */
export const wellnessAdvice = (health: HealthLead): string =>
  health === 'on'
    ? 'Apple Health is on, but nothing from it has reached TrainWise yet. Wear your watch overnight, or let it share wellness with Intervals.icu.'
    : `Wear your watch overnight and let it share wellness with Intervals.icu${health === 'off' ? ', or turn on Apple Health' : ''}.`

const lead = (
  view: ReadinessView,
  earlier: boolean,
  morning: string,
  health: HealthLead
) => {
  if (view.kind === 'needs-wellness')
    return {
      title: 'Readiness needs your sleep, resting heart rate or HRV',
      body: `${wellnessAdvice(health)} After two weeks, TrainWise can say each morning how ready you are.`,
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
  planned,
  health,
  children,
}: {
  readonly readiness: ReadinessRow
  readonly today: string
  /** What today holds in the plan, so a day with nothing planned gets no advice on training. */
  readonly planned: TodayPlanned
  /** Apple Health, where the phone has it, for the wellness Readiness lacks. */
  readonly health?: HealthLead
  /** Today's Check-in, below the parts it may change. */
  readonly children?: ReactNode
}) {
  const view = describeReadiness(readiness, today, planned)
  const earlier = readiness.day < today
  const day = readinessDay(readiness.day, today)
  const { title, body } = lead(
    view,
    earlier,
    morningOf(readiness.day, today),
    health
  )
  const heading =
    view.kind === 'judged' && earlier
      ? `${capitalised(day)}: ${title.toLowerCase()}`
      : title
  const needs = view.kind === 'needs-wellness'
  const toHealth = needs && health !== undefined
  const link = toHealth
    ? health === 'off'
      ? 'Turn on Apple Health'
      : 'Apple Health'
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
          })),
        ]
      : []
  // The same line the Readiness screen shows, so both say one time for one judgement.
  const worked = lowerFirst(workedOutLine(readiness.workedOutAt, today))
  const caption = needs ? 'Readiness' : `Readiness · ${worked}`
  // A comma where the caption has a dot, so VoiceOver reads a pause rather than the dot.
  const spoken = needs ? 'Readiness' : `Readiness, ${worked}`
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
        accessibilityLabel={[spoken, heading, body, parts]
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
        <Text variant="caption">{caption}</Text>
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
        {/* The whole card is the button, so the link needs no touch target of its own, and its gaps match the card's. */}
        <View className="flex-row items-center gap-1">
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
