import type { Priority, ScenarioChange } from '@repo/contracts'
import { router } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { useAvailability } from '@/availability/availability-form'
import { useLiveQuery } from '@/db/live-query'
import { goalEvents as goalEventsTable } from '@/db/schema'
import { formatDayOfYear, formatHours } from '@/format/format'
import { readGoalEvents } from '@/goal-events/rows'
import { dateOf } from '@/plan/days'
import { readSeasonPlans, SEASON_PLAN_TABLES } from '@/plan/rows'
import { weeksOf } from '@/plan/week'
import { readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { useToday } from '@/time-off/today'
import { Button } from '@/ui/button'
import { ChoiceList } from '@/ui/choice-list'
import { SegmentedControl } from '@/ui/segmented-control'
import { EmptyState } from '@/ui/states'
import { Stepper } from '@/ui/stepper'
import { Text } from '@/ui/text'

import {
  paramsOf,
  percentOf,
  signedHours,
  stepHours,
  stepShare,
  WHAT_IFS,
  type WhatIfKind,
  weeksToMiss,
} from './change'
import { explore } from './explore'

const GOAL_EVENT_TABLES = [goalEventsTable]

const SPORTS = ['Run', 'Ride'] as const
const SPORT_OF = { Run: 'running', Ride: 'cycling' } as const

const PRIORITIES: readonly {
  readonly value: Priority
  readonly title: string
  readonly detail: string
}[] = [
  {
    value: 'A',
    title: 'A · the main goal',
    detail: 'The season is built to peak here.',
  },
  {
    value: 'B',
    title: 'B · important',
    detail: 'A short taper, but training carries on around it.',
  },
  {
    value: 'C',
    title: 'C · for fun or practice',
    detail: 'Trained through, used as a hard workout.',
  },
]

// "Base, week 3 of 6.", where the week sits in the season, as the Plan tab says it.
const placeOf = (
  week:
    | { readonly phase: string; readonly number: number; readonly of: number }
    | undefined
) =>
  week === undefined ? '' : `${week.phase}, week ${week.number} of ${week.of}.`

const keep = <T,>(_: T, next: T): T => next

/** Opens the answer in the sheet's place, once the server has been asked. */
const ask = (change: ScenarioChange) => {
  const at = explore(change)
  router.replace({
    pathname: '/what-if/answer',
    params: { ...paramsOf(change), at },
  })
}

function SeeWhatChanges({
  change,
}: {
  readonly change: ScenarioChange | undefined
}) {
  if (change === undefined) return null
  return (
    <Button
      testID="see-what-changes"
      label="See what changes"
      onPress={() => ask(change)}
    />
  )
}

function SportHours({ start }: { readonly start: ScenarioChange | undefined }) {
  const availability = useAvailability()
  const first =
    start?.kind === 'sport-hours' ? start : { sport: 'cycling', hours: 1 }
  const [sport, chooseSport] = useActionState(
    keep<'running' | 'cycling'>,
    first.sport === 'running' ? 'running' : 'cycling'
  )
  const [hours, setHours] = useActionState(keep<number>, first.hours)
  const held = availability?.hoursPerWeek
  const up = stepHours(hours, 1, held)
  const down = stepHours(hours, -1, held)
  const set = (next: number | undefined) => {
    if (next !== undefined) startTransition(() => setHours(next))
  }
  return (
    <>
      <SegmentedControl
        label="Sport"
        options={SPORTS}
        value={sport === 'running' ? 'Run' : 'Ride'}
        onChange={(next) => startTransition(() => chooseSport(SPORT_OF[next]))}
      />
      <Stepper
        testID="what-if-hours"
        label={`${sport === 'running' ? 'Running' : 'Riding'} a week`}
        value={signedHours(hours)}
        canDecrease={down !== undefined}
        canIncrease={up !== undefined}
        onDecrease={() => set(down)}
        onIncrease={() => set(up)}
      />
      {held === undefined ? null : (
        <Text variant="caption">
          {`You said you can train ${formatHours(held)} a week; this plans ${formatHours(held + hours)}.`}
        </Text>
      )}
      <SeeWhatChanges change={{ kind: 'sport-hours', sport, hours }} />
    </>
  )
}

function MissWeek({ start }: { readonly start: ScenarioChange | undefined }) {
  const today = useToday()
  const { current } = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const season = weeksOf(current?.phases ?? [])
  const mondays = weeksToMiss(
    season.map((week) => week.startsOn),
    timeOff,
    today
  )
  const asked = start?.kind === 'miss-week' ? start.weekOf : undefined
  const [chosen, choose] = useActionState(keep<string | undefined>, asked)
  const at = Math.max(0, chosen === undefined ? 0 : mondays.indexOf(chosen))
  const week = mondays[at]
  if (week === undefined)
    return (
      <EmptyState
        title="No week to miss"
        message="Every week left in your plan has begun or is already time off."
      />
    )
  const move = (by: 1 | -1) => {
    const next = mondays[at + by]
    if (next !== undefined) startTransition(() => choose(next))
  }
  return (
    <>
      <Stepper
        testID="what-if-week"
        label="Week of"
        value={formatDayOfYear(dateOf(week), dateOf(today))}
        canDecrease={at > 0}
        canIncrease={at < mondays.length - 1}
        onDecrease={() => move(-1)}
        onIncrease={() => move(1)}
      />
      <Text variant="caption">
        {`${placeOf(season.find((each) => each.startsOn === week))} Weeks you already have time off for are left out.`}
      </Text>
      <SeeWhatChanges change={{ kind: 'miss-week', weekOf: week }} />
    </>
  )
}

function GoalEventPriority({
  start,
}: {
  readonly start: ScenarioChange | undefined
}) {
  const today = useToday()
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES).filter(
    ({ date }) => date > today
  )
  const first = start?.kind === 'goal-event-priority' ? start : undefined
  const [chosenId, chooseEvent] = useActionState(
    keep<string | undefined>,
    first?.goalEventId ?? events[0]?.id
  )
  const event = events.find(({ id }) => id === chosenId) ?? events[0]
  const [priority, choosePriority] = useActionState(
    keep<Priority | undefined>,
    first?.priority
  )
  if (event === undefined)
    return (
      <EmptyState
        title="No goal event ahead"
        message="Add a goal event, and you can see what another priority for it would change."
      />
    )
  const offered = PRIORITIES.filter(({ value }) => value !== event.priority)
  const picked = offered.some(({ value }) => value === priority)
    ? priority
    : undefined
  return (
    <>
      {events.length < 2 ? null : (
        <ChoiceList
          label="Goal event"
          value={event.id}
          onChange={(id) =>
            startTransition(() => {
              chooseEvent(id)
              choosePriority(undefined)
            })
          }
          choices={events.map(({ id, name, date, priority: now }) => ({
            value: id,
            title: name,
            detail: `${formatDayOfYear(dateOf(date), dateOf(today))} · now ${now === 'A' ? 'an' : 'a'} ${now} race`,
            testID: `what-if-event-${id}`,
          }))}
        />
      )}
      <ChoiceList
        label={`${event.name} as`}
        value={picked}
        onChange={(next) => startTransition(() => choosePriority(next))}
        choices={offered.map((choice) => ({
          ...choice,
          testID: `what-if-priority-${choice.value}`,
        }))}
      />
      <SeeWhatChanges
        change={
          picked === undefined
            ? undefined
            : {
                kind: 'goal-event-priority',
                goalEventId: event.id,
                priority: picked,
              }
        }
      />
    </>
  )
}

function LessVolume({ start }: { readonly start: ScenarioChange | undefined }) {
  const [share, setShare] = useActionState(
    keep<number>,
    start?.kind === 'less-volume' ? start.share : 0.8
  )
  const up = stepShare(share, 1)
  const down = stepShare(share, -1)
  const set = (next: number | undefined) => {
    if (next !== undefined) startTransition(() => setShare(next))
  }
  return (
    <>
      <Stepper
        testID="what-if-share"
        label="Train at"
        value={percentOf(share)}
        canDecrease={down !== undefined}
        canIncrease={up !== undefined}
        onDecrease={() => set(down)}
        onIncrease={() => set(up)}
      />
      <Text variant="caption">
        of your usual Training Load and hours, every week.
      </Text>
      <SeeWhatChanges change={{ kind: 'less-volume', share }} />
    </>
  )
}

function AnotherStrength() {
  return (
    <>
      <Text>
        A first strength session each week where your plan has none, or a second
        where it has one.
      </Text>
      <SeeWhatChanges change={{ kind: 'another-strength' }} />
    </>
  )
}

/** One what-if's own control, set from `start` when the Athlete comes back to change it, and the way to ask. */
export function AskSheet({
  kind,
  start,
}: {
  readonly kind: WhatIfKind
  readonly start: ScenarioChange | undefined
}) {
  const what = WHAT_IFS.find((each) => each.kind === kind)
  return (
    <View testID={`ask-${kind}`} className="gap-5">
      <View className="gap-1">
        <Text variant="heading">{what?.title ?? 'What if'}</Text>
        <Text variant="caption">
          TrainWise plans it on a copy of your plan, so your plan stays as it
          is.
        </Text>
      </View>
      {kind === 'sport-hours' ? (
        <SportHours start={start} />
      ) : kind === 'miss-week' ? (
        <MissWeek start={start} />
      ) : kind === 'goal-event-priority' ? (
        <GoalEventPriority start={start} />
      ) : kind === 'less-volume' ? (
        <LessVolume start={start} />
      ) : (
        <AnotherStrength />
      )}
    </View>
  )
}
