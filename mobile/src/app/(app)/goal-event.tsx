import type { GoalEvent, Priority } from '@repo/contracts'
import { router, useLocalSearchParams } from 'expo-router'
import { startTransition, useActionState, useMemo } from 'react'
import { Alert, View } from 'react-native'

import { startChange } from '@/subscription/start-change'
import { confirmSaved } from '@/ui/saved'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { formatDate } from '@/format/format'
import { countGoalEvents } from '@/goal-events/describe'
import {
  calendarDate,
  dayOf,
  EMPTY_INPUT,
  furthestDate,
  type GoalEventInput,
  COURSE_TYPES,
  inputOf,
  PRIORITIES,
  RUN_DISTANCES,
  slowTargetWarning,
  timeReading,
} from '@/goal-events/form'
import {
  type GoalEventFormAction,
  goalEventFormReducer,
  startGoalEventForm,
} from '@/goal-events/form-state'
import { fromRow, readGoalEvent, GOAL_EVENT_TABLES } from '@/goal-events/rows'
import { newId } from '@/outbox/send'
import { AboveKeyboard } from '@/ui/above-keyboard'
import { Button } from '@/ui/button'
import { ChoiceList } from '@/ui/choice-list'
import { Chip } from '@/ui/chip'
import { DateField } from '@/ui/date-field'
import { FieldProblem } from '@/ui/field-problem'
import { Stacking } from '@/ui/stacking'
import { Screen } from '@/ui/screen'
import { SegmentedControl } from '@/ui/segmented-control'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/text'
import { TextField } from '@/ui/text-field'

// sportLabel's words, as literal types the segmented control can hand back.
const SPORTS = ['Run', 'Ride'] as const
const SPORT_OF = { Run: 'running', Ride: 'cycling' } as const
const LABEL_OF = { running: 'Run', cycling: 'Ride' } as const

/** Adds a Goal Event, or changes or removes the one `id` names. */
export default function GoalEventScreen() {
  const { id, from, opener } = useLocalSearchParams<{
    id?: string
    /** The screen this one was opened from, named in the link back. */
    from?: string
    /** 'forecast' when opened from a Forecast, which a removal takes away too. */
    opener?: string
  }>()
  const db = useDatabase()
  const others = useLiveQuery(countGoalEvents, GOAL_EVENT_TABLES)
  // Read once, so removing it here, or an Update, never swaps the form out while it is open.
  const row = useMemo(
    () => (id === undefined ? undefined : readGoalEvent(db, id)),
    [db, id]
  )
  const back = from ?? 'Goal events'
  if (id === undefined)
    return (
      <GoalEventForm event={null} others={others} back={back} opener={opener} />
    )
  if (row === undefined)
    return (
      <View testID="goal-event-gone" className="flex-1 bg-background">
        <Screen title="Goal event" back={back}>
          <EmptyState
            title="This goal event is gone"
            message="It was removed, or TrainWise did not save it. The goal events list shows the ones you have."
            action={{
              label: 'Back to goal events',
              onPress: () => router.back(),
            }}
          />
        </Screen>
      </View>
    )
  return (
    <GoalEventForm
      event={fromRow(row)}
      others={others}
      back={back}
      opener={opener}
    />
  )
}

function GoalEventForm({
  event,
  others,
  back,
  opener,
}: {
  readonly event: GoalEvent | null
  /** How many Goal Events the Athlete has, to refuse one past the limit. */
  readonly others: number
  readonly back: string
  readonly opener: string | undefined
}) {
  const db = useDatabase()
  const start = event === null ? EMPTY_INPUT : inputOf(event)
  const [state, dispatch] = useActionState(
    goalEventFormReducer({
      event,
      others,
      today: () => calendarDate(new Date()),
      newId,
      save: (command) => {
        startChange(db, (write) => write(command))
      },
      done: () => {
        confirmSaved()
        router.back()
      },
    }),
    startGoalEventForm(start)
  )
  const act = (action: GoalEventFormAction) =>
    startChange(db, () => startTransition(() => dispatch(action)))
  // Before the keyboard opens, so nothing is typed that could not be kept.
  const onField = () => {
    startChange(db, () => {})
  }
  const edit = (change: Partial<GoalEventInput>) =>
    act({ type: 'edit', change })
  const { input, problems } = state
  const warning = slowTargetWarning(input)

  const remove = () => {
    if (event === null) return
    startChange(db, () => confirmRemove(event))
  }
  const confirmRemove = ({ id, name }: GoalEvent) =>
    Alert.alert(
      `Remove ${name}?`,
      'TrainWise stops planning your season around it.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () =>
            startChange(db, (write) => {
              // Its Forecast goes too, so a removal from there returns to whatever opened the Forecast.
              if (opener === 'forecast' && router.canDismiss())
                router.dismiss(2)
              else router.back()
              write({
                name: 'removeGoalEvent',
                payload: { id },
              })
            }),
        },
      ]
    )

  return (
    <View testID="goal-event" className="flex-1 bg-background">
      <Screen
        title={event === null ? 'Add a goal event' : 'Change goal event'}
        back={back}
      >
        <TextField
          onFocus={onField}
          testID="goal-event-name"
          label="Event"
          defaultValue={start.name}
          onChangeText={(name) => edit({ name })}
          placeholder="e.g. Autumn half marathon"
          // Opens the calendar, as tapping the date does, which the keyboard covers at the largest text size.
          onNext={() => {
            if (!state.picking) act({ type: 'pick' })
          }}
          problem={problems.name}
        />
        <DateField
          testID="goal-event-date"
          label="Date"
          value={input.date === null ? null : dayOf(input.date)}
          valueText={input.date === null ? null : formatDate(dayOf(input.date))}
          initial={dayOf(state.today ?? input.date ?? '2000-01-01')}
          open={state.picking}
          onToggle={() => act({ type: 'pick' })}
          onChange={(day) => edit({ date: calendarDate(day) })}
          minimumDate={
            state.today === null
              ? undefined
              : dayOf(earliestDay(state.today, event?.date ?? null))
          }
          maximumDate={
            state.today === null ? undefined : dayOf(furthestDate(state.today))
          }
          problem={problems.date}
        />
        <View className="gap-1.5">
          <Text variant="label">Sport</Text>
          <SegmentedControl
            label="Sport"
            options={SPORTS}
            value={LABEL_OF[input.sport]}
            onChange={(label) => edit({ sport: SPORT_OF[label] })}
          />
        </View>
        <View className="gap-2">
          <TextField
            onFocus={onField}
            key={state.presets}
            testID="goal-event-distance"
            label="Distance in km"
            defaultValue={state.presets === 0 ? start.distance : input.distance}
            onChangeText={(distance) => edit({ distance })}
            placeholder="e.g. 21.1"
            keyboardType="decimal-pad"
            problem={problems.distance}
          />
          {input.sport === 'running' ? (
            <View className="flex-row flex-wrap gap-2">
              {RUN_DISTANCES.map(({ label, distance }) => (
                <Chip
                  key={label}
                  testID={`goal-event-distance-${label}`}
                  label={label}
                  onPress={() => act({ type: 'preset', distance })}
                />
              ))}
            </View>
          ) : null}
        </View>
        <View className="gap-3">
          <Text className="font-semibold">
            Course{' '}
            <Text tone="muted" className="font-normal">
              optional
            </Text>
          </Text>
          <Text variant="caption">
            How hilly is it? Your forecast allows for the climbing each kind of
            course can have.
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {COURSE_TYPES.map(({ label, value }) => (
              <Chip
                key={value}
                testID={`goal-event-course-${value}`}
                label={label}
                selected={input.courseType === value}
                // Tapped again, it is no longer given.
                onPress={() =>
                  edit({
                    courseType: input.courseType === value ? null : value,
                  })
                }
              />
            ))}
          </View>
          <TextField
            onFocus={onField}
            testID="goal-event-climbing"
            label="Total climbing in m"
            defaultValue={start.climbing}
            onChangeText={(climbing) => edit({ climbing })}
            placeholder="e.g. 1200"
            keyboardType="number-pad"
            hint="If you know it, the exact climbing narrows your forecast."
            problem={problems.climbing}
          />
        </View>

        <ChoiceList
          label="How much does it matter?"
          choices={PRIORITIES}
          value={input.priority}
          onChange={(priority: Priority) => edit({ priority })}
        />

        <View className="gap-2">
          <Text className="font-semibold">
            Target{' '}
            <Text tone="muted" className="font-normal">
              optional
            </Text>
          </Text>
          <Text variant="caption">
            Hours and minutes, such as 1:45. Leave the first blank to simply
            finish.
          </Text>
          <AboveKeyboard className="gap-2">
            <Stacking>
              {(stacked) => (
                <View className={stacked ? 'gap-4' : 'flex-row gap-2'}>
                  <View className={stacked ? '' : 'flex-1'}>
                    <TextField
                      onFocus={onField}
                      testID="goal-event-minimum"
                      label="Happy with"
                      // From the draft, so they keep what was typed when the text size flips how they sit.
                      defaultValue={input.minimum}
                      onChangeText={(minimum) => edit({ minimum })}
                      placeholder="e.g. 1:45"
                      keyboardType="numbers-and-punctuation"
                      hint={timeReading(input.minimum) ?? undefined}
                      problem={problems.minimum}
                    />
                  </View>
                  <View className={stacked ? '' : 'flex-1'}>
                    <TextField
                      onFocus={onField}
                      testID="goal-event-stretch"
                      label="Stretch"
                      defaultValue={input.stretch}
                      onChangeText={(stretch) => edit({ stretch })}
                      placeholder="e.g. 1:40"
                      keyboardType="numbers-and-punctuation"
                      hint={timeReading(input.stretch) ?? undefined}
                      problem={problems.stretch}
                    />
                  </View>
                </View>
              )}
            </Stacking>
            {warning === null ? null : <FieldProblem message={warning} />}
          </AboveKeyboard>
        </View>

        <View className="gap-1 rounded-xl bg-surface px-3.5 py-3">
          <Text className="font-semibold">What happens next</Text>
          <Text variant="caption">
            TrainWise drafts your season plan around your goal events and shows
            you what changes. A plan you have accepted stays until you accept
            the new one.
          </Text>
        </View>
        {problems.limit === undefined ? null : (
          <FieldProblem message={problems.limit} />
        )}
        <Button
          testID="save-goal-event"
          label={event === null ? 'Save goal event' : 'Save changes'}
          onPress={() => act({ type: 'save' })}
        />
        {event === null ? null : (
          <Button
            testID="remove-goal-event"
            label="Remove goal event"
            onPress={remove}
            variant="outline"
          />
        )}
      </Screen>
    </View>
  )
}

// A Goal Event that has passed keeps its day, so the calendar must still reach it.
const earliestDay = (today: string, kept: string | null): string =>
  kept !== null && kept < today ? kept : today
