import { useLocalSearchParams } from 'expo-router'
import { Text as NativeText, View } from 'react-native'

import { useLiveQuery } from '@/db/live-query'
import { keepTogether } from '@/format/format'
import { GOAL_EVENT_TABLES, readGoalEvents } from '@/goal-events/rows'
import { dateOf } from '@/plan/days'
import {
  type ComparedDay,
  compareWeek,
  type DaySide,
  weekTitle,
} from '@/plan/draft-compare'
import {
  ApproveFooter,
  ExerciseChangeLine,
  NoDraft,
  spokenExercise,
  Was,
} from '@/plan/draft-parts'
import { usePlans } from '@/plan/use-plans'
import { Screen } from '@/ui/screen'
import { SPORT_FILLS } from '@/ui/sport'
import { Text } from '@/ui/text'

const spoken = (sides: readonly DaySide[]) =>
  sides.length === 0
    ? 'Rest'
    : sides.map(({ title, detail }) => `${title}, ${detail}`).join('; ')

const OWN_DROPPED = 'Drops the exercise changes you made.'

const spokenDay = (day: ComparedDay) =>
  [
    `${day.label}. ${spoken(day.now)}.`,
    ...(day.workoutsChange ? [`Was ${spoken(day.was)}.`] : []),
    ...day.exercises.map((change) => `${spokenExercise(change)}.`),
    ...(day.ownDropped ? [OWN_DROPPED] : []),
    ...(day.changed ? [] : ['Same as now.']),
  ].join(' ')

/** A Week of the Draft day by day: what each day becomes, and what it was. */
export default function DraftWeekScreen() {
  const { monday, from } = useLocalSearchParams<{
    monday: string
    /** The Phase it was opened from, for the link back. */
    from?: string
  }>()
  const { current, draft, today, own } = usePlans()
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  if (current === undefined || draft === undefined)
    return <NoDraft title="The new draft" />
  const heading = weekTitle(draft, monday, today)
  const days = compareWeek(current, draft, monday, events, dateOf(today), own)
  const changed = days.filter((day) => day.changed).length

  return (
    <Screen
      title={heading.dates}
      eyebrow={heading.place}
      back={from ?? 'The new draft'}
      backTo="/draft"
      footer={<ApproveFooter />}
    >
      <Text testID="draft-week" variant="caption" className="-mt-2">
        {changed === 0
          ? 'The draft leaves every day of this week as it is.'
          : `${changed} ${changed === 1 ? 'day changes' : 'days change'} in the draft.`}
      </Text>
      <View>
        {days.map((day) => (
          <View
            key={day.day}
            testID={day.changed ? 'draft-day-changed' : 'draft-day-same'}
            accessible
            accessibilityLabel={spokenDay(day)}
            className={`flex-row gap-3 border-b border-border py-2.5 ${day.changed ? '' : 'opacity-60'}`}
          >
            <Text variant="label" className="w-24">
              {day.label}
            </Text>
            <View className="flex-1 gap-1">
              {day.now.length === 0 ? (
                <Text className="font-medium">Rest</Text>
              ) : (
                day.now.map((side) => <Side key={side.key} side={side} />)
              )}
              {day.workoutsChange ? (
                <View className="gap-0.5">
                  <Text variant="caption">Was</Text>
                  {day.was.length === 0 ? (
                    <Was text="Rest" />
                  ) : (
                    day.was.map((side) => (
                      <Was
                        key={side.key}
                        text={keepTogether(`${side.title}, ${side.detail}`)}
                      />
                    ))
                  )}
                </View>
              ) : null}
              {day.exercises.length === 0 ? null : (
                <View testID="draft-day-exercises" className="gap-2 pt-1 pl-4">
                  {day.exercises.map((change) => (
                    <ExerciseChangeLine key={change.key} change={change} />
                  ))}
                  {day.ownDropped ? (
                    <Text variant="caption" tone="foreground">
                      {OWN_DROPPED}
                    </Text>
                  ) : null}
                </View>
              )}
            </View>
          </View>
        ))}
      </View>
    </Screen>
  )
}

function Side({ side }: { readonly side: DaySide }) {
  return (
    <View className="gap-0.5">
      <View className="flex-row items-center gap-2">
        <View className={`size-2 rounded-full ${SPORT_FILLS[side.sport]}`} />
        <Text className="flex-1 font-medium">{side.title}</Text>
      </View>
      <NativeText className="pl-4 font-sans text-sm text-muted">
        {keepTogether(side.detail)}
      </NativeText>
    </View>
  )
}
