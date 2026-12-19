import type {
  CoachCard,
  ForecastCard,
  ReadinessCard,
  WeekCard,
  WorkoutCard,
} from '@repo/contracts'
import { type Href, router } from 'expo-router'
import type { ReactNode } from 'react'
import { Text as NativeText, Pressable, View } from 'react-native'

import { ComparisonHeadline } from '@/activities/planned-vs-done'
import { formatCount, formatDuration } from '@/format/format'
import { describeForecast } from '@/forecast/describe'
import { ForecastSummary, OutlookIcon } from '@/forecast/forecast-view'
import { describeReadiness, partViews } from '@/readiness/describe'
import { InCard } from '@/ui/card'
import { Icon } from '@/ui/icon'
import { RangeBar } from '@/ui/range-bar'
import { SPORT_FILLS, sportLabel } from '@/ui/sport'
import { Stacking } from '@/ui/stacking'
import { Stat, StatGrid } from '@/ui/stat'
import { Text } from '@/ui/text'

import {
  cardDay,
  cardRoute,
  effortMeter,
  forecastRowOf,
  mainSetOf,
  measuredParts,
  type RowTag,
  TAG_WORDS,
  type WeekRow,
  weekCardView,
} from './view'

// Each tag's tone, always beside its word: Missed and Not as written in caution, Done in positive, Today in accent.
const TAG_TONES: Readonly<
  Record<RowTag, 'foreground' | 'caution' | 'positive' | 'accent'>
> = {
  extra: 'foreground',
  'not-as-written': 'caution',
  missed: 'caution',
  done: 'positive',
  today: 'accent',
}

/** "Not as written" is a diamond beside its words, so it never rests on colour. */
function Diamond() {
  return <View className="size-2 rotate-45 rounded-[1px] bg-caution" />
}

/** A card's title and day, with a chevron that says the whole card opens. */
function Head({
  title,
  sub,
}: {
  readonly title: string
  readonly sub: string
}) {
  return (
    <View className="flex-row items-start gap-2">
      <View className="flex-1 gap-0.5">
        <Text className="font-semibold">{title}</Text>
        <Text variant="caption">{sub}</Text>
      </View>
      <Icon
        name="forward"
        size={18}
        line="body"
        colorClassName="accent-muted"
      />
    </View>
  )
}

/** Inside the card under its header: what moved on the phone since the answer, which the tap then shows. */
export function ChangedSince({ words }: { readonly words: string }) {
  return (
    <View
      testID="coach-card-changed"
      className="flex-row items-start gap-2 rounded-lg bg-surface px-2.5 py-2"
    >
      <Icon
        name="clock"
        size={16}
        line="caption"
        colorClassName="accent-foreground"
      />
      <View className="flex-1">
        <Text variant="caption" tone="foreground" className="font-medium">
          Changed since this answer
        </Text>
        <Text variant="caption">{words}</Text>
      </View>
    </View>
  )
}

function Bar({ row }: { readonly row: WeekRow }) {
  return (
    <View className="h-2.5 flex-1">
      {row.done > 0 ? (
        <View
          className={`absolute inset-y-0 left-0 rounded-full ${SPORT_FILLS[row.sport]}`}
          style={{ width: `${row.done * 100}%` }}
        />
      ) : null}
      {row.planned > 0 ? (
        <View
          className="absolute inset-y-0 left-0 rounded-full border-[1.5px] border-muted"
          style={{ width: `${row.planned * 100}%` }}
        />
      ) : null}
    </View>
  )
}

function Row({ row }: { readonly row: WeekRow }) {
  return (
    <View className="gap-1">
      <Stacking>
        {(stacked) => (
          <View className={stacked ? 'gap-0.5' : 'flex-row items-center gap-2'}>
            <Text
              variant="caption"
              tone="foreground"
              numberOfLines={stacked ? undefined : 1}
              className={`font-medium ${stacked ? '' : 'flex-1'}`}
            >
              {row.title}
            </Text>
            {row.tag === undefined ? null : (
              <View className="flex-row items-center gap-1">
                {row.tag === 'not-as-written' ? <Diamond /> : null}
                <Text
                  variant="caption"
                  tone={TAG_TONES[row.tag]}
                  className="font-semibold"
                >
                  {TAG_WORDS[row.tag]}
                </Text>
              </View>
            )}
          </View>
        )}
      </Stacking>
      <View className="flex-row items-center gap-2">
        <Bar row={row} />
        <Text variant="caption" className="tabular-nums">
          {row.time}
        </Text>
      </View>
    </View>
  )
}

const LEGEND_SPORTS = {
  running: 'Run',
  cycling: 'Ride',
  strength: 'Strength',
  mobility: 'Mobility',
} as const

/** The Week: done against planned in two tiles, then each day's Workouts on one time scale, outline planned and fill done. */
function WeekCardBody({
  card,
  today,
}: {
  readonly card: WeekCard
  readonly today: string
}) {
  const view = weekCardView(card, today)
  return (
    <>
      <StatGrid columns={2}>
        <Stat
          label="Time"
          value={view.time.done}
          detail={`of ${view.time.planned} planned`}
        />
        <Stat
          label="Training Load"
          value={view.load.done}
          detail={`of ${view.load.planned} planned`}
        />
      </StatGrid>
      <View>
        {view.days.map((day) => (
          <View
            key={day.day}
            className="flex-row gap-2.5 border-t border-border py-2"
          >
            <Text
              variant="caption"
              tone={day.isToday ? 'accent' : 'foreground'}
              className={`${day.weekday.includes(' to ') ? 'min-w-9' : 'w-9'} font-semibold`}
            >
              {day.weekday}
            </Text>
            <View className="flex-1 gap-2">
              {day.rows.length === 0 ? (
                <View className="flex-row items-center gap-2">
                  <View
                    className={`size-2 rounded-full ${day.outside === undefined ? 'bg-border' : 'border border-border'}`}
                  />
                  <Text
                    variant="caption"
                    className={
                      day.outside === undefined ? 'font-medium' : 'italic'
                    }
                  >
                    {day.outside ?? 'Rest'}
                  </Text>
                </View>
              ) : (
                day.rows.map((row) => <Row key={row.key} row={row} />)
              )}
            </View>
          </View>
        ))}
      </View>
      <View className="flex-row flex-wrap gap-x-3 gap-y-1">
        <View className="flex-row items-center gap-1.5">
          <View className="h-2 w-4 rounded-full border-[1.5px] border-muted" />
          <Text variant="caption">Planned</Text>
        </View>
        {view.sports.map((sport) => (
          <View key={sport} className="flex-row items-center gap-1.5">
            <View className={`h-2 w-4 rounded-full ${SPORT_FILLS[sport]}`} />
            <Text variant="caption">{LEGEND_SPORTS[sport]}</Text>
          </View>
        ))}
      </View>
    </>
  )
}

/** One Activity against its Workout: the verdict, the main set, the time and load, and how hard it felt. */
export function WorkoutCardBody({ card }: { readonly card: WorkoutCard }) {
  const main = mainSetOf(card)
  const { time, trainingLoad } = card.comparison
  const effort = card.effort === null ? undefined : effortMeter(card.effort)
  return (
    <>
      <ComparisonHeadline comparison={card.comparison} sport={card.sport} />
      {main === undefined ? null : (
        <View className="gap-1.5">
          <View className="flex-row items-baseline justify-between gap-2">
            <Text variant="caption" tone="foreground" className="font-medium">
              {main.name}
            </Text>
            <Text variant="caption" className="tabular-nums">
              <Text
                variant="caption"
                tone="foreground"
                className="font-semibold"
              >
                {main.done}
              </Text>
              {` ${main.planned}`}
            </Text>
          </View>
          <View className="h-2.5">
            <View
              className={`absolute inset-y-0 left-0 rounded-full ${SPORT_FILLS[card.sport]}`}
              style={{ width: `${main.share * 100}%` }}
            />
            <View className="absolute inset-0 rounded-full border-[1.5px] border-muted" />
          </View>
          {main.band === undefined ? null : (
            <View className="gap-1 pt-1.5">
              <Text variant="caption" tone="foreground" className="font-medium">
                {main.band.name}
              </Text>
              <RangeBar
                low={main.band.low}
                high={main.band.high}
                value={main.band.value}
                label={`${main.band.done}, ${main.band.planned}`}
              />
              <View className="flex-row flex-wrap justify-between gap-x-2">
                <Text
                  variant="caption"
                  tone="foreground"
                  className="font-semibold tabular-nums"
                >
                  {main.band.done}
                </Text>
                <Text variant="caption" className="tabular-nums">
                  {main.band.planned}
                </Text>
              </View>
            </View>
          )}
        </View>
      )}
      {time === null && trainingLoad === null ? null : (
        <StatGrid columns={2}>
          {time === null ? null : (
            <Stat
              label="Time"
              value={formatDuration(time.done)}
              detail={`planned ${formatDuration(time.planned)}`}
            />
          )}
          {trainingLoad === null ? null : (
            <Stat
              label="Training Load"
              value={formatCount(trainingLoad.done)}
              detail={`planned ${formatCount(trainingLoad.planned)}`}
            />
          )}
        </StatGrid>
      )}
      {effort === undefined ? null : (
        <View
          accessible
          accessibilityLabel={`How hard it felt: ${effort.word.toLowerCase()}, ${card.effort} of 10`}
          className="gap-1.5"
        >
          <View className="flex-row items-baseline justify-between">
            <Text variant="caption" tone="foreground" className="font-medium">
              How hard it felt
            </Text>
            <Text variant="caption" tone="foreground" className="font-semibold">
              {effort.word}
            </Text>
          </View>
          <View className="flex-row gap-0.5">
            {[0, 1, 2, 3, 4].map((at) => (
              <View
                key={at}
                className={`h-2 flex-1 rounded-sm ${at < effort.filled ? 'bg-foreground' : 'bg-border'}`}
              />
            ))}
          </View>
          <View className="flex-row justify-between">
            <Text variant="caption">Easy</Text>
            <Text variant="caption">Hardest</Text>
          </View>
        </View>
      )}
    </>
  )
}

/** The judgement and each measured part on its Usual Range; the Check-in's answers and Form stay on the Readiness screen. */
function ReadinessCardBody({
  card,
  today,
}: {
  readonly card: ReadinessCard
  readonly today: string
}) {
  const parts = measuredParts(card)
  const view = describeReadiness({ ...card, parts }, today, 'training')
  const shown = partViews(parts, {
    day: card.day,
    today,
    judged: view.kind === 'judged',
  })
  return (
    <>
      {view.kind === 'judged' ? (
        <View className="gap-1">
          <View className="flex-row items-center gap-2">
            <Icon
              name={view.judgement}
              size={26}
              line={28}
              colorClassName="accent-foreground"
            />
            <NativeText className="flex-1 font-sans text-2xl font-bold text-foreground">
              {view.word}
            </NativeText>
          </View>
          <Text className="font-semibold">{view.means}</Text>
        </View>
      ) : (
        <Text className="font-semibold">Too little to judge yet</Text>
      )}
      <View className="gap-2.5">
        {shown.map((part) => (
          <View
            key={part.part}
            accessible
            accessibilityLabel={part.label}
            className="gap-1 border-t border-border pt-2.5"
          >
            <View className="flex-row items-baseline justify-between gap-2">
              <Text className="font-semibold">{part.name}</Text>
              {part.value === undefined ? null : (
                <Text className="font-semibold tabular-nums">{part.value}</Text>
              )}
            </View>
            {part.bar === undefined ? null : (
              <RangeBar
                low={part.bar.low}
                high={part.bar.high}
                value={part.bar.value}
                label={part.label}
              />
            )}
            <View className="flex-row items-start gap-1">
              {part.arrow === undefined ? null : (
                <Icon
                  name={part.arrow}
                  size={16}
                  line="caption"
                  colorClassName={
                    part.against ? 'accent-caution' : 'accent-muted'
                  }
                />
              )}
              <Text
                variant="caption"
                tone={part.against ? 'caution' : 'muted'}
                className={`flex-1 ${part.against ? 'font-semibold' : ''}`}
              >
                {part.words}
              </Text>
            </View>
            {part.usual === undefined ? null : (
              <Text variant="caption">{part.usual}</Text>
            )}
          </View>
        ))}
      </View>
    </>
  )
}

/** The range on the day on the Forecast's ruler with both Targets and their outlooks, or the Forecast screen's words for no range yet. */
function ForecastCardBody({
  card,
  today,
}: {
  readonly card: ForecastCard
  readonly today: string
}) {
  const described = describeForecast(forecastRowOf(card), {
    today,
    heldBefore: undefined,
  })
  return (
    <>
      <ForecastSummary described={described} sport={card.sport} inCard />
      {described.targets.length === 0 ? null : (
        <View>
          {described.targets.map((target) => (
            <View
              key={target.name}
              className="min-h-10 flex-row items-center gap-2.5 border-t border-border"
            >
              <OutlookIcon outlook={target.outlook} />
              <Text
                variant="caption"
                tone="foreground"
                className="flex-1 font-medium tabular-nums"
              >
                {target.name}
              </Text>
              <Text
                variant="caption"
                tone="foreground"
                className="font-semibold"
              >
                {target.words}
              </Text>
            </View>
          ))}
        </View>
      )}
    </>
  )
}

const headOf = (
  card: CoachCard,
  today: string,
  workoutTitle: string | undefined
) => {
  if (card.kind === 'week') {
    const view = weekCardView(card, today)
    return { title: view.span, sub: view.place, label: view.label }
  }
  if (card.kind === 'workout') {
    const title = workoutTitle ?? sportLabel[card.sport]
    return {
      title,
      sub: cardDay(card.date, today),
      label: `${title}, ${cardDay(card.date, today)}, planned against done.`,
    }
  }
  if (card.kind === 'readiness') {
    const day = `${cardDay(card.day, today)}${card.day === today ? ', this morning' : ''}`
    return { title: 'Readiness', sub: day, label: `Readiness, ${day}.` }
  }
  const sub = `${cardDay(card.date, today)} · ${card.priority} race`
  return { title: card.name, sub, label: `${card.name}'s forecast, ${sub}.` }
}

/**
 * A card the Coach showed beside its words, drawn from the numbers it read
 * then and kept with the answer. The whole card is one button that opens
 * the screen as it is now; a Week's Workout not done as written gets its
 * own line under the rows, to its Activity.
 */
export function CoachCardView({
  card,
  today,
  changed,
  workoutTitle,
  onOpen = (route) => router.push(route),
}: {
  readonly card: CoachCard
  /** The phone's YYYY-MM-DD. */
  readonly today: string
  /** What moved on the phone since, in words. */
  readonly changed?: string
  /** The Workout's name as the plan on the phone has it, for a Workout card. */
  readonly workoutTitle?: string
  /** Opens a screen the card stands for, such as after closing the sheet it sits in. */
  readonly onOpen?: (route: Href) => void
}) {
  const head = headOf(card, today, workoutTitle)
  const body: ReactNode =
    card.kind === 'week' ? (
      <WeekCardBody card={card} today={today} />
    ) : card.kind === 'workout' ? (
      <WorkoutCardBody card={card} />
    ) : card.kind === 'readiness' ? (
      <ReadinessCardBody card={card} today={today} />
    ) : (
      <ForecastCardBody card={card} today={today} />
    )
  const off =
    card.kind === 'week' ? weekCardView(card, today).notAsWritten : undefined
  return (
    <InCard value>
      <View
        testID={`coach-card-${card.kind}`}
        className="rounded-2xl border border-border"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={head.label}
          accessibilityHint={changed}
          onPress={() => onOpen(cardRoute(card))}
          className="gap-3 p-4 active:opacity-70"
        >
          <Head title={head.title} sub={head.sub} />
          {changed === undefined ? null : <ChangedSince words={changed} />}
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="gap-3"
          >
            {body}
          </View>
        </Pressable>
        {off === undefined ? null : (
          <Pressable
            testID="coach-card-not-as-written"
            accessibilityRole="button"
            accessibilityLabel={`Not as written: ${off.words}`}
            onPress={() => onOpen(`/activity/${off.activityId}?from=Coach`)}
            className="min-h-11 flex-row items-center gap-2 border-t border-border px-4 active:opacity-70"
          >
            <Diamond />
            <Text
              variant="caption"
              tone="foreground"
              className="flex-1 font-medium"
            >
              {off.words}
            </Text>
            <Icon name="forward" size={16} colorClassName="accent-muted" />
          </Pressable>
        )}
      </View>
    </InCard>
  )
}
