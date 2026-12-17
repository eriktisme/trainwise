import type { ReadinessPart, WellnessDay } from '@repo/contracts'
import { router } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { Text as NativeText, Pressable, View } from 'react-native'

import { ChartSection } from '@/charts/chart-section'
import { ChartTable } from '@/charts/chart-table'
import type { Condition } from '@/condition/condition'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { RangeBar } from '@/ui/range-bar'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

import {
  type AnswerView,
  describeReadiness,
  groupParts,
  morningOf,
  type PartView,
  readinessDay,
  shownToday,
  type TodayPlanned,
  workedOutLine,
} from './describe'
import { type HealthLead, wellnessAdvice } from './readiness-word'
import type { ReadinessRow } from './rows'
import { formWeek, type WeekDay, wellnessWeek } from './week'
import { WeekChart } from './week-chart'

const flip = (open: boolean) => !open

function PartWeek({
  part,
  days,
}: {
  readonly part: PartView
  readonly days: readonly WeekDay[]
}) {
  const [open, toggle] = useActionState(flip, false)
  return (
    <View>
      <Pressable
        testID={`readiness-week-${part.part}`}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${part.name}, last 7 days`}
        onPress={() => startTransition(toggle)}
        className="min-h-11 flex-row items-center gap-2 active:opacity-70"
      >
        <NativeText className="flex-1 font-sans text-md font-medium text-foreground">
          Last 7 days
        </NativeText>
        <Icon
          name={open ? 'up' : 'down'}
          size={18}
          colorClassName="accent-muted"
        />
      </Pressable>
      {open ? (
        <ChartSection
          testID={`readiness-week-${part.part}-section`}
          title={`${part.name}, last 7 days`}
          summary={
            part.usual === undefined
              ? 'Each morning’s value, as it arrived.'
              : 'Each morning’s value, against the usual range it was judged with.'
          }
          chart={
            <WeekChart days={days} low={part.bar?.low} high={part.bar?.high} />
          }
          table={
            <ChartTable
              columns={['Day', part.name]}
              rows={days.map(({ label, shown }) => ({
                label,
                values: [shown],
              }))}
            />
          }
        />
      ) : null}
    </View>
  )
}

function Part({
  part,
  days,
  hollow,
}: {
  readonly part: PartView
  readonly days: readonly WeekDay[]
  readonly hollow: boolean
}) {
  const muted = part.quality !== 'today'
  return (
    <View
      testID={`readiness-part-${part.part}`}
      className="gap-1.5 border-t border-border pt-3"
    >
      <View accessible accessibilityLabel={part.label} className="gap-1.5">
        {/* At the accessibility text sizes the value moves under the name, or the value squeezes the name until it breaks mid-word. */}
        <Stacking>
          {(stacked) => (
            <View
              className={stacked ? 'gap-1' : 'flex-row items-baseline gap-3'}
            >
              <NativeText
                className={`font-sans text-lg font-semibold text-foreground ${stacked ? '' : 'flex-1'}`}
              >
                {part.name}
              </NativeText>
              {part.value === undefined ? null : (
                <NativeText
                  className={`font-sans text-lg font-semibold tabular-nums ${muted ? 'text-muted' : 'text-foreground'}`}
                >
                  {part.value}
                </NativeText>
              )}
            </View>
          )}
        </Stacking>
        {part.bar === undefined ? null : (
          <RangeBar
            low={part.bar.low}
            high={part.bar.high}
            value={part.bar.value}
            hollow={hollow}
            label={part.label}
          />
        )}
        <View className="flex-row items-start gap-1">
          {part.arrow === undefined ? null : (
            <Icon
              name={part.arrow}
              size={16}
              // The line height of text-sm, so the arrow stays on the first line when the words wrap.
              line={18}
              colorClassName={part.against ? 'accent-caution' : 'accent-muted'}
            />
          )}
          <NativeText
            className={`flex-1 font-sans text-sm ${part.against ? 'font-semibold text-caution' : 'text-muted'}`}
          >
            {part.words}
          </NativeText>
        </View>
        {part.usual === undefined ? null : (
          <Text variant="caption">{part.usual}</Text>
        )}
        {part.source === '' ? null : (
          <Text variant="caption">{part.source}</Text>
        )}
      </View>
      {days.some(({ value }) => value !== undefined) ? (
        <PartWeek part={part} days={days} />
      ) : (
        <View className="h-1" />
      )}
    </View>
  )
}

/** The Athlete's own Check-in answers, in their words, never as a measurement. */
function Answers({ answers }: { readonly answers: readonly AnswerView[] }) {
  if (answers.length === 0) return null
  return (
    <View testID="readiness-answers" className="gap-3">
      <Text variant="heading">What you said</Text>
      {answers.map(({ question, name, said, counted }) => (
        <View
          key={question}
          accessible
          accessibilityLabel={`${name}: ${said}${counted ? ', which counts against the day' : ''}`}
          className="gap-0.5 border-t border-border pt-3"
        >
          <NativeText className="font-sans text-lg font-semibold text-foreground">
            {name}
          </NativeText>
          <Text>{`${said}.`}</Text>
          <NativeText
            className={`font-sans text-sm ${counted ? 'font-semibold text-caution' : 'text-muted'}`}
          >
            {counted
              ? 'Counts once, beside what was measured'
              : 'Counts only beside something measured off'}
          </NativeText>
        </View>
      ))}
    </View>
  )
}

function Group({
  title,
  parts,
  weeks,
}: {
  readonly title: string
  readonly parts: readonly PartView[]
  readonly weeks: (part: PartView) => readonly WeekDay[]
}) {
  if (parts.length === 0) return null
  return (
    <View className="gap-3">
      <Text variant="heading">{title}</Text>
      {parts.map((part) => (
        <Part
          key={part.part}
          part={part}
          days={weeks(part)}
          hollow={part.quality === 'earlier'}
        />
      ))}
    </View>
  )
}

/**
 * The Readiness screen's content: the judgement and its reasons, then every
 * part grouped by what it did to the judgement, each on its range bar with
 * where it came from and its last 7 days behind a tap.
 */
export function ReadinessDetail({
  readiness,
  wellness,
  conditions,
  today: phoneToday,
  planned,
  health,
}: {
  readonly readiness: ReadinessRow
  readonly wellness: readonly WellnessDay[]
  /** Fitness, Fatigue and Form by day from the phone's Activities, for Form's week. */
  readonly conditions: readonly Condition[] | undefined
  /** The phone's YYYY-MM-DD. */
  readonly today: string
  /** Apple Health, where the phone has it, for the wellness Readiness lacks. */
  /** What today holds in the plan, so a day with nothing planned gets no advice on training. */
  readonly planned: TodayPlanned
  readonly health?: HealthLead
}) {
  const today = shownToday(readiness.day, phoneToday)
  const view = describeReadiness(readiness, today, planned)
  const earlier = readiness.day < today
  const morning = morningOf(readiness.day, today)
  const groups = groupParts(view.parts, view.kind === 'judged')
  const weeks = (part: PartView): readonly WeekDay[] => {
    if (part.part === 'form') return formWeek(conditions, readiness.day, today)
    const source = readiness.parts.find(
      (each: ReadinessPart) => each.part === part.part
    )
    return source === undefined
      ? []
      : wellnessWeek(source, part.part, wellness, readiness.day, today)
  }
  return (
    <View testID="readiness" className="gap-6">
      <View className="gap-2">
        <View className="flex-row items-start gap-1.5">
          <Icon
            name="clock"
            size={16}
            line="caption"
            colorClassName="accent-muted"
          />
          <Text variant="caption" className="flex-1">
            {workedOutLine(readiness.workedOutAt, phoneToday)}
          </Text>
        </View>
        {earlier ? (
          <Text tone="muted">
            {`This is ${readinessDay(readiness.day, today)}’s Readiness. Today’s comes with the next update.`}
          </Text>
        ) : null}
        {view.kind === 'judged' ? (
          <View className="gap-1.5">
            <View className="flex-row items-start gap-2">
              <Icon
                name={view.judgement}
                size={28}
                // The line height of text-3xl, so the shape stays on the first line when the word wraps.
                line={32}
                colorClassName={earlier ? 'accent-muted' : 'accent-foreground'}
              />
              <NativeText
                testID="readiness-word"
                accessibilityRole="header"
                className={`flex-1 font-sans text-3xl font-bold ${earlier ? 'text-muted' : 'text-foreground'}`}
              >
                {view.word}
              </NativeText>
            </View>
            <Text className="font-semibold">{view.means}</Text>
            {view.reasons.map((reason) => (
              <Text key={reason}>{reason}</Text>
            ))}
            {view.unwell === undefined ? null : (
              <View
                testID="readiness-unwell"
                className="rounded-xl bg-surface p-3"
              >
                <Text>{view.unwell}</Text>
              </View>
            )}
          </View>
        ) : (
          <View className="gap-1.5">
            <NativeText
              testID="readiness-word"
              accessibilityRole="header"
              className="font-sans text-2xl font-bold text-foreground"
            >
              {view.kind === 'needs-wellness'
                ? 'Readiness needs your sleep, resting heart rate or HRV'
                : 'Too little to judge yet'}
            </NativeText>
            <Text>
              {view.kind === 'needs-wellness'
                ? `${wellnessAdvice(health)} Readiness compares each morning with what is usual for you, which takes two weeks of values.`
                : 'Readiness compares each morning with what is usual for you, which takes two weeks of values. It never guesses.'}
            </Text>
            {view.kind === 'needs-wellness' && health !== undefined ? (
              <Button
                testID="readiness-apple-health"
                label={
                  health === 'off' ? 'Turn on Apple Health' : 'Apple Health'
                }
                variant="outline"
                onPress={() => router.push('/apple-health')}
              />
            ) : null}
          </View>
        )}
      </View>
      <Group
        title={
          earlier
            ? `Counted against ${readinessDay(readiness.day, today)}`
            : 'Counting against today'
        }
        parts={groups.against}
        weeks={weeks}
      />
      <Group
        title="Within or better than usual"
        parts={groups.usual}
        weeks={weeks}
      />
      <Group
        title={`Measured ${morning}`}
        parts={groups.measured}
        weeks={weeks}
      />
      <Answers answers={view.answers} />
      <Group
        title={earlier ? 'Not counted' : 'Not counted today'}
        parts={groups.notCounted}
        weeks={weeks}
      />
    </View>
  )
}
