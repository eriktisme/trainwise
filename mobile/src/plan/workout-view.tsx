import type { PlannedWorkout } from '@repo/contracts'
import { Text as NativeText, Pressable, View } from 'react-native'

import type { GoalEventLine } from '@/forecast/goal-event-line'
import { NOT_ADVICE, workoutFuelling } from '@/fuelling/fuelling'
import { GoalEventLineView } from '@/forecast/goal-event-line-view'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { SPORT_FILLS } from '@/ui/sport'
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
  type WhyPart,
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
}: {
  readonly workout: WeekWorkout
  readonly changing: ExerciseChanging | undefined
}) {
  const rows = exerciseRows(workout.exercises)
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
            const spoken = spokenDetail(
              [
                row.name,
                row.sets,
                ...how,
                ...(note === null ? [] : [note]),
              ].join(', ')
            )
            const content = (
              <>
                {stacked ? null : (
                  <Text variant="caption" className="w-6 font-semibold">
                    {String(index + 1)}
                  </Text>
                )}
                <View className={`gap-0.5 ${stacked ? '' : 'flex-1'}`}>
                  <Text className="font-medium">{row.name}</Text>
                  {how.length === 0 ? null : (
                    // The dot keeps to the part before it, so a wrapped line never starts with one.
                    <Text variant="caption">{how.join('\u00a0· ')}</Text>
                  )}
                </View>
                <Text className="font-semibold tabular-nums">{row.sets}</Text>
              </>
            )
            return (
              <View key={row.key} className="border-b border-border">
                {changing === undefined ? (
                  <View
                    accessible
                    accessibilityLabel={spoken}
                    className={`gap-x-3 gap-y-0.5 py-3 ${stacked ? '' : 'flex-row items-baseline'}`}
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
                    className={`gap-x-3 gap-y-0.5 py-3 active:opacity-70 ${stacked ? '' : 'flex-row items-baseline'}`}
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

function Why({
  parts,
  goal,
}: {
  readonly parts: readonly WhyPart[]
  readonly goal: GoalEventLine | undefined
}) {
  return (
    <View testID="workout-why" className="gap-3">
      <Text variant="heading" accessibilityRole="header">
        Why this workout
      </Text>
      {parts.map(({ question, answer }) => (
        <View key={question ?? answer} className="gap-1">
          {question === undefined ? null : (
            <Text variant="label" tone="muted" accessibilityRole="header">
              {question}
            </Text>
          )}
          <Text>{answer}</Text>
        </View>
      ))}
      {goal === undefined ? null : (
        <GoalEventLineView line={goal} variant="body" from="Workout" />
      )}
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
}: {
  readonly workout: WeekWorkout
  /** Undefined when the plan came from an API older than steps. */
  readonly steps: readonly WorkoutStep[] | undefined
  readonly why: readonly WhyPart[]
  /** Which Goal Event it is for and how the current Phase moved its range, when there is one to say. */
  readonly goal?: GoalEventLine
  readonly watch: WatchLine | undefined
  /** How TrainWise answered it once missed, a line each; undefined unless it was missed. */
  readonly missed?: readonly string[]
  /** Its exercise change actions, only for a strength Workout the Athlete may change. */
  readonly changing?: ExerciseChanging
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
        <Exercises workout={workout} changing={changing} />
        <Why parts={why} goal={goal} />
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
      <Why parts={why} goal={goal} />
    </>
  )
}
