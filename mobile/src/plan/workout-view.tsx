import type { PlannedWorkout } from '@repo/contracts'
import {
  addWeightOf,
  cueOf,
  lastLiftedOf,
  type LiftedSession,
} from '@repo/strength'
import { Text as NativeText, Pressable, View } from 'react-native'

import type { GoalEventLine } from '@/forecast/goal-event-line'
import { NOT_ADVICE, workoutFuelling } from '@/fuelling/fuelling'
import { GoalEventLineView } from '@/forecast/goal-event-line-view'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { NumberRow } from '@/ui/number-row'
import { Stacking } from '@/ui/stacking'
import { SPORT_FILLS } from '@/ui/sport'
import { strengthOf } from '@/strength/changes'
import { LikeSwapCard } from '@/strength/mark-toggles'
import { Text } from '@/ui/text'
import { ZoneChip } from '@/ui/zone-chip'

import { exerciseRows, spokenDetail } from './workout'
import {
  intensityStrip,
  noThreshold,
  noThresholdWords,
  stepRows,
  testPacing,
  type WatchLine,
  type WeekWorkout,
  type WhyLayout,
  type WorkoutStep,
  withoutPowerMeter,
  workoutSummary,
} from './workout-detail'

const WATCH_TONES = {
  positive: 'text-positive',
  caution: 'text-caution',
  muted: 'text-muted',
} as const

const WATCH_ICONS = {
  positive: { name: 'check', color: 'accent-positive' },
  caution: { name: 'caution', color: 'accent-caution' },
} as const

export function Watch({ line }: { readonly line: WatchLine }) {
  const icon = line.tone === 'muted' ? undefined : WATCH_ICONS[line.tone]
  return (
    <View testID="workout-watch" className="flex-row items-start gap-2">
      {icon === undefined ? null : (
        <Icon
          name={icon.name}
          size={16}
          line="caption"
          colorClassName={icon.color}
        />
      )}
      <NativeText
        className={`flex-1 font-sans text-sm ${WATCH_TONES[line.tone]}`}
      >
        {line.text}
      </NativeText>
    </View>
  )
}

function Missed({ lines }: { readonly lines: readonly string[] }) {
  return (
    // At the accessibility text sizes the mark goes above, so the words keep the width.
    <Stacking>
      {(stacked) => (
        <View
          testID="workout-missed"
          accessible
          accessibilityLabel={['Missed', ...lines].join('. ')}
          className={stacked ? 'gap-1' : 'flex-row items-start gap-2'}
        >
          <Icon
            name="caution"
            size={16}
            line="label"
            colorClassName="accent-caution"
          />
          <View className="flex-1 gap-0.5">
            <Text variant="label" tone="caution">
              Missed
            </Text>
            {lines.map((line) => (
              <Text key={line} variant="caption" tone="foreground">
                {line}
              </Text>
            ))}
          </View>
        </View>
      )}
    </Stacking>
  )
}

// The strip's bars reach this share of its height at the hardest intensity, 1 to 6.
const HEIGHTS = ['20%', '32%', '48%', '64%', '82%', '100%'] as const

export function IntensityStrip({
  workout,
  steps,
}: {
  readonly workout: PlannedWorkout
  readonly steps: readonly WorkoutStep[]
}) {
  const { bars, spoken } = intensityStrip(steps)
  if (bars.length === 0) return null
  return (
    <View
      testID="workout-strip"
      accessible
      accessibilityRole="image"
      accessibilityLabel={spoken}
      className="h-18 flex-row items-end gap-0.5 rounded-xl bg-surface p-2"
    >
      {bars.map((bar) => (
        <View
          key={bar.key}
          className={`rounded-sm ${bar.work ? SPORT_FILLS[workout.sport] : 'bg-muted opacity-40'}`}
          style={{
            flex: bar.minutes,
            height: HEIGHTS[Math.min(Math.max(bar.level, 1), 6) - 1],
          }}
        />
      ))}
    </View>
  )
}

function Steps({
  workout,
  steps,
}: {
  readonly workout: PlannedWorkout
  readonly steps: readonly WorkoutStep[] | undefined
}) {
  return (
    <Stacking>
      {(stacked) => (
        <View testID="workout-steps">
          {steps !== undefined && steps.length > 0 && noThreshold(steps) ? (
            <Text variant="caption" className="pb-1">
              {noThresholdWords(workout.sport)}.
            </Text>
          ) : null}
          {stepRows(workout, steps).map((row) => (
            <View
              key={row.key}
              accessible
              accessibilityLabel={row.spoken}
              className={`gap-x-3 gap-y-1 border-b border-border py-3 ${stacked ? '' : 'flex-row'}`}
            >
              {stacked && row.time === '' ? null : (
                <Text
                  className={`font-semibold tabular-nums ${stacked ? '' : 'w-16'}`}
                >
                  {row.time}
                </Text>
              )}
              <View className="flex-1 gap-0.5">
                <Text className="font-medium">{row.name}</Text>
                {row.target === '' ? null : (
                  <Text variant="caption">{row.target}</Text>
                )}
              </View>
              {row.zone === null ? null : (
                <ZoneChip shade={row.zone} badge={`Z${row.zone}`} />
              )}
            </View>
          ))}
        </View>
      )}
    </Stacking>
  )
}

/** What the Athlete can change on a strength Workout's exercises, and what they changed. */
export interface ExerciseChanging {
  /** What changed on each exercise in the order shown, such as "Swapped from back squat", or null for one as planned. */
  readonly notes: readonly (string | null)[]
  readonly onOpen: (at: number) => void
  readonly onUndo: (at: number) => void
  readonly onReorder: () => void
  /** Why TrainWise undid a change made on this phone, until the Athlete dismisses it. */
  readonly undone?: { readonly message: string; readonly onDismiss: () => void }
  /** After a swap, asks whether the Athlete wants what they swapped in from now on. */
  readonly likeSwap?: {
    readonly title: string
    readonly onLike: () => void
    readonly onJustToday: () => void
  }
}

function Exercises({
  workout,
  changing,
  lifted,
}: {
  readonly workout: WeekWorkout
  readonly lifted: readonly LiftedSession[]
  readonly changing: ExerciseChanging | undefined
}) {
  const rows = exerciseRows(workout.exercises)
  const minutes = workout.minutes ?? 0
  const cues = workout.exercises.map((each) => cueOf(strengthOf(each), minutes))
  const lastTimes = workout.exercises.map((each) =>
    each.kilograms === null
      ? lastLiftedOf(strengthOf(each), lifted, workout.date)
      : null
  )
  const addWeight = lastTimes.some((each) => each !== null)
    ? addWeightOf(minutes)
    : null
  if (rows.length === 0)
    return (
      <Text testID="workout-exercises" variant="caption">
        This plan was drafted before TrainWise listed exercises, so your next
        plan lists them.
      </Text>
    )
  return (
    <Stacking>
      {(stacked) => (
        <View testID="workout-exercises">
          {changing === undefined ? null : (
            <View className="flex-row items-center justify-between gap-3">
              <Text variant="heading" accessibilityRole="header">
                Exercises
              </Text>
              {/* One exercise has no order to change. */}
              {rows.length < 2 ? null : (
                <Button
                  testID="exercises-reorder"
                  variant="plain"
                  label="Reorder"
                  onPress={changing.onReorder}
                />
              )}
            </View>
          )}
          {changing?.undone === undefined ? null : (
            <View testID="exercises-undone" className="gap-1 pt-2">
              <Text variant="caption" tone="caution">
                {changing.undone.message}
              </Text>
              <Button
                variant="plain"
                label="Dismiss"
                onPress={changing.undone.onDismiss}
              />
            </View>
          )}
          {rows.map((row, index) => {
            const how = [row.load, row.rest].filter((part) => part !== null)
            const note = changing?.notes[index] ?? null
            const cue = cues[index] ?? null
            const last = lastTimes[index] ?? null
            const spoken = spokenDetail(
              [
                row.name,
                row.sets,
                ...how,
                ...(note === null ? [] : [note]),
                ...(last === null ? [] : [last.replaceAll(' · ', ', ')]),
                ...(cue === null ? [] : [cue]),
              ].join(', ')
            )
            const caption = how.join('\u00a0· ')
            const content = (
              <>
                <View
                  className={`gap-x-3 gap-y-0.5 ${stacked ? '' : 'flex-row items-baseline'}`}
                >
                  {stacked ? null : (
                    <Text variant="caption" className="w-6 font-semibold">
                      {String(index + 1)}
                    </Text>
                  )}
                  <Text className={`font-medium ${stacked ? '' : 'flex-1'}`}>
                    {row.name}
                  </Text>
                  <Text className="font-semibold tabular-nums">{row.sets}</Text>
                </View>
                {/* Under the name and across to the edge, so a cue takes as few lines as it can. */}
                <View className={`gap-0.5 ${stacked ? '' : 'pl-9'}`}>
                  {caption === '' ? null : (
                    // The dot keeps to the part before it, so a wrapped line never starts with one.
                    <Text variant="caption">
                      {caption.charAt(0).toUpperCase() + caption.slice(1)}
                    </Text>
                  )}
                  {last === null ? null : (
                    <Text
                      testID={`exercise-${index}-last`}
                      variant="caption"
                      tone="foreground"
                    >
                      {/* No-break spaces keep each weight whole, and a dot off the start of a wrapped line. */}
                      {last
                        .replaceAll(' kg', '\u00a0kg')
                        .replaceAll(' · ', '\u00a0· ')}
                    </Text>
                  )}
                  {cue === null ? null : <Text variant="caption">{cue}</Text>}
                </View>
              </>
            )
            return (
              <View key={row.key} className="border-b border-border">
                {changing === undefined ? (
                  <View
                    accessible
                    accessibilityLabel={spoken}
                    className="gap-0.5 py-3"
                  >
                    {content}
                  </View>
                ) : (
                  <Pressable
                    testID={`exercise-${index}`}
                    accessibilityRole="button"
                    accessibilityLabel={spoken}
                    accessibilityHint="Opens its sets, reps and swaps"
                    onPress={() => changing.onOpen(index)}
                    className="gap-0.5 py-3 active:opacity-70"
                  >
                    {content}
                  </Pressable>
                )}
                {note === null || changing === undefined ? null : (
                  <View
                    testID={`exercise-${index}-changed`}
                    className={`flex-row flex-wrap items-baseline gap-x-2 pb-2 ${stacked ? '' : 'pl-9'}`}
                  >
                    <Text variant="caption">{`${note} ·`}</Text>
                    <Pressable
                      testID={`exercise-${index}-undo`}
                      accessibilityRole="button"
                      accessibilityLabel={`Undo: ${note}`}
                      hitSlop={12}
                      onPress={() => changing.onUndo(index)}
                      className="active:opacity-70"
                    >
                      <Text
                        variant="caption"
                        tone="accent"
                        className="font-medium"
                      >
                        Undo
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            )
          })}
          {addWeight === null ? null : (
            <Text
              testID="exercises-add-weight"
              variant="caption"
              className="pt-3"
            >
              {addWeight}
            </Text>
          )}
          {changing?.likeSwap === undefined ? null : (
            <LikeSwapCard {...changing.likeSwap} />
          )}
        </View>
      )}
    </Stacking>
  )
}

function Fuelling({ workout }: { readonly workout: PlannedWorkout }) {
  const groups = workoutFuelling(workout.fuelling)
  if (groups.length === 0) return null
  return (
    <View testID="workout-fuelling" className="gap-2">
      <Text variant="heading" accessibilityRole="header">
        Fuelling
      </Text>
      {/* At the accessibility text sizes the label goes above, as a step's time does. */}
      <Stacking>
        {(stacked) => (
          <View>
            {groups.map(({ when, title, items }) => (
              <View
                key={when}
                testID={`workout-fuel-${when}`}
                accessible
                accessibilityLabel={[
                  title,
                  ...items.flatMap(({ text, detail }) =>
                    detail === undefined ? [text] : [text, detail]
                  ),
                ].join('. ')}
                className={`gap-x-3 gap-y-1 border-b border-border py-3 ${stacked ? '' : 'flex-row'}`}
              >
                <Text className={`font-semibold ${stacked ? '' : 'w-16'}`}>
                  {title}
                </Text>
                <View className="flex-1 gap-2">
                  {items.map(({ code, text, detail }) => (
                    <View key={code} className="gap-0.5">
                      <Text>{text}</Text>
                      {detail === undefined ? null : (
                        <Text variant="caption">{`${detail}.`}</Text>
                      )}
                    </View>
                  ))}
                </View>
              </View>
            ))}
          </View>
        )}
      </Stacking>
      <Text variant="caption">{NOT_ADVICE}</Text>
    </View>
  )
}

function PhaseBar({
  phase,
  goal,
}: {
  readonly phase: NonNullable<WhyLayout['phase']>
  readonly goal: string | undefined
}) {
  return (
    <View testID="workout-why-phase" className="gap-1.5">
      <View
        accessible
        accessibilityLabel={`${phase.name}, week ${phase.week} of ${phase.weeks}`}
        className="gap-1.5"
      >
        <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
          <Text variant="label">{phase.name}</Text>
          <Text variant="caption">{`week ${phase.week} of ${phase.weeks}`}</Text>
        </View>
        <View className={`flex-row ${phase.weeks > 12 ? 'gap-0.5' : 'gap-1'}`}>
          {Array.from({ length: phase.weeks }, (_, at) => (
            <View
              key={at}
              className={`h-2 flex-1 rounded-full ${at + 1 === phase.week ? 'bg-foreground' : 'bg-border'}`}
            />
          ))}
        </View>
      </View>
      {goal === undefined ? null : (
        <View accessible className="flex-row items-start gap-1.5">
          <Icon
            name="flag"
            size={14}
            line="caption"
            colorClassName="accent-muted"
          />
          <Text variant="caption" className="flex-1">
            {goal}
          </Text>
        </View>
      )}
    </View>
  )
}

// The tallest day's bar, in points.
const DAY_HEIGHT = 56

function WeekStrip({
  week,
  sport,
}: {
  readonly week: WhyLayout['week']
  readonly sport: PlannedWorkout['sport']
}) {
  const at = week.days.findIndex(({ marked }) => marked)
  // Past the middle of the Week the label ends under its day, so it never runs off the edge.
  const late = at > 3
  return (
    <View testID="workout-why-week" className="gap-1.5">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
        <Text variant="label">This week</Text>
        {week.usual === undefined ? null : (
          <Text variant="caption">{week.usual}</Text>
        )}
      </View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={week.spoken}
        className="gap-1"
      >
        <View className="flex-row gap-1.5">
          {week.days.map((day) => (
            <View key={day.date} className="flex-1 gap-1">
              <View className="justify-end" style={{ height: DAY_HEIGHT }}>
                {day.share === 0 ? (
                  <View className="h-0.5 rounded-sm bg-border" />
                ) : (
                  <View
                    className={`rounded-sm ${day.marked ? SPORT_FILLS[sport] : 'bg-band'}`}
                    style={{ height: Math.max(4, day.share * DAY_HEIGHT) }}
                  />
                )}
              </View>
              <NativeText
                className={`text-center font-sans text-xs ${day.marked ? 'font-semibold text-foreground' : 'text-muted'}`}
              >
                {day.letter}
              </NativeText>
            </View>
          ))}
        </View>
        {at === -1 ? null : (
          <View className={late ? 'flex-row-reverse' : 'flex-row'}>
            <View style={{ flex: late ? 6 - at : at }} />
            <NativeText
              className={`font-sans text-xs font-semibold text-accent ${late ? 'text-right' : ''}`}
              style={{ flex: late ? at + 1 : 7 - at }}
            >
              ▲ This one
            </NativeText>
          </View>
        )}
      </View>
    </View>
  )
}

function Why({
  why,
  goal,
  sport,
}: {
  readonly why: WhyLayout
  readonly goal: GoalEventLine | undefined
  readonly sport: PlannedWorkout['sport']
}) {
  const heading = (
    <Text variant="heading" accessibilityRole="header">
      Why this workout
    </Text>
  )
  const line =
    goal === undefined ? null : (
      <GoalEventLineView line={goal} variant="body" from="Workout" />
    )
  // A plan from before the reasons keeps its paragraphs, which say what it trains and where it sits.
  if (why.before.length > 0)
    return (
      <View testID="workout-why" className="gap-3">
        {heading}
        {why.before.map(({ answer }) => (
          <Text key={answer}>{answer}</Text>
        ))}
        {line}
      </View>
    )
  return (
    <View testID="workout-why" className="gap-4">
      <View className="gap-0.5">
        {heading}
        {why.trains === undefined ? null : (
          <Text variant="caption">{why.trains}</Text>
        )}
      </View>
      {why.phase === undefined ? null : (
        <PhaseBar phase={why.phase} goal={why.goal} />
      )}
      <WeekStrip week={why.week} sport={sport} />
      {why.facts.length === 0 ? null : (
        <View>
          {why.facts.map(({ number, words }) => (
            <NumberRow
              key={`${number ?? ''}${words}`}
              testID="workout-why-fact"
              number={number}
              words={words}
              className="border-t border-border"
            />
          ))}
        </View>
      )}
      {line}
    </View>
  )
}

/**
 * One planned Workout: what to do step by step in the Athlete's own
 * numbers, how hard it gets over time, how to fuel a long one, why it is in
 * the plan, and whether it is on the watch. Strength lists its exercises
 * instead.
 */
export function WorkoutView({
  workout,
  steps,
  why,
  goal,
  watch,
  missed,
  changing,
  lifted = [],
}: {
  readonly workout: WeekWorkout
  /** Undefined when the plan came from an API older than steps. */
  readonly steps: readonly WorkoutStep[] | undefined
  readonly why: WhyLayout
  /** Which Goal Event it is for and how the current Phase moved its range, when there is one to say. */
  readonly goal?: GoalEventLine
  readonly watch: WatchLine | undefined
  /** How TrainWise answered it once missed, a line each; undefined unless it was missed. */
  readonly missed?: readonly string[]
  /** Its exercise change actions, only for a strength Workout the Athlete may change. */
  readonly changing?: ExerciseChanging
  /** The Athlete's strength Activities, newest first, to say what they lifted last time. */
  readonly lifted?: readonly LiftedSession[]
}) {
  const summary = (
    <>
      <Text testID="workout-summary" className="-mt-3">
        {workoutSummary(workout)}
      </Text>
      {missed === undefined ? null : <Missed lines={missed} />}
    </>
  )
  if (workout.sport === 'strength' || workout.sport === 'mobility')
    return (
      <>
        {summary}
        <Exercises workout={workout} changing={changing} lifted={lifted} />
        <Why why={why} goal={goal} sport={workout.sport} />
        {watch === undefined ? null : <Watch line={watch} />}
      </>
    )
  const noPowerMeter = withoutPowerMeter(workout, steps)
  const pacing = testPacing(workout)
  return (
    <>
      {summary}
      {watch === undefined ? null : <Watch line={watch} />}
      {steps === undefined ? null : (
        <IntensityStrip workout={workout} steps={steps} />
      )}
      <Steps workout={workout} steps={steps} />
      {pacing === undefined ? null : (
        <View testID="workout-pacing" className="gap-1">
          <Text className="font-semibold" accessibilityRole="header">
            How to pace it
          </Text>
          {pacing.map((line) => (
            <Text key={line}>{line}</Text>
          ))}
        </View>
      )}
      {noPowerMeter === undefined ? null : (
        <View className="gap-1">
          <Text className="font-semibold" accessibilityRole="header">
            If you have no power meter
          </Text>
          <Text>{noPowerMeter}</Text>
        </View>
      )}
      <Fuelling workout={workout} />
      <Why why={why} goal={goal} sport={workout.sport} />
    </>
  )
}
