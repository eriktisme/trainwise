import { router } from 'expo-router'
import { Text as NativeText, Pressable, View } from 'react-native'

import { startChange } from '@/subscription/start-change'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { useToday } from '@/format/today'
import { dismissInsight } from '@/insights/insights'
import { dayOf } from '@/plan/days'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { RaceResultBar } from '@/ui/race-result-bar'
import { Text } from '@/ui/text'

import { homeRace, type RaceRecapView, type RecoveryView } from './recap'
import { RACE_TABLES, readRaceInputs } from './rows'

/** The race, its time, how it went and the bar, at the top of the recap. */
export function RaceResult({ view }: { readonly view: RaceRecapView }) {
  return (
    <View className="gap-6">
      <View className="gap-1">
        <Text variant="caption">{view.heading}</Text>
        <NativeText
          testID="race-time"
          // As large as a screen title can grow, so seven digits still fit a phone's width.
          maxFontSizeMultiplier={1.5}
          className="font-sans text-5xl font-bold text-foreground tabular-nums"
        >
          {view.time}
        </NativeText>
        <Text testID="race-verdict">{view.verdict}</Text>
      </View>
      <RaceResultBar
        testID="race-bar"
        result={view.bar.result}
        band={view.bar.band}
        marks={view.bar.ticks}
        label={view.bar.label}
      />
      {view.learned === undefined ? null : (
        <View className="gap-1 rounded-xl bg-surface p-3">
          <Text variant="label" accessibilityRole="header">
            What your Forecast takes from it
          </Text>
          <Text>{view.learned}</Text>
        </View>
      )}
    </View>
  )
}

/** The recovery Proposal for the race, as its card says it; reviewing it is the footer's button. */
export function RecoveryCard({
  recovery,
}: {
  readonly recovery: RecoveryView
}) {
  return (
    <View
      testID="race-recovery"
      className="gap-1.5 rounded-2xl border border-border p-4"
    >
      <NativeText className="font-sans text-sm font-semibold text-accent">
        {recovery.waiting ? 'Recovery, waiting for you' : 'Recovery, approved'}
      </NativeText>
      <Text className="font-semibold">{recovery.title}</Text>
      <Text variant="caption">{recovery.body}</Text>
    </View>
  )
}

/** The question of what comes next, once recovery is over with no Goal Event ahead. */
export function NextCard() {
  return (
    <View testID="race-next" className="gap-1.5 rounded-2xl bg-accent-soft p-4">
      <Text className="font-semibold">Recovery is done. What is next?</Text>
      <Text variant="caption">
        Add your next Goal Event and TrainWise plans the season towards it.
      </Text>
    </View>
  )
}

/** The recap's one next step, held below the scroll: reviewing recovery, or adding the next Goal Event. */
export function RecapFooter({ view }: { readonly view: RaceRecapView }) {
  const db = useDatabase()
  const { next, recovery } = view
  if (next !== undefined)
    return (
      <>
        <Button
          testID="add-next-goal-event"
          label="Add a Goal Event"
          onPress={() =>
            startChange(db, () =>
              router.push({
                pathname: '/goal-event',
                params: { from: 'Your race' },
              })
            )
          }
        />
        <Button
          testID="not-yet"
          variant="plain"
          label="Not yet"
          hint="Stops asking, on every phone of yours"
          onPress={() => dismissInsight(db, next)}
        />
      </>
    )
  if (recovery?.waiting !== true) return null
  return (
    <Button
      testID="review-recovery"
      label="Review recovery"
      onPress={() =>
        router.push({
          pathname: '/proposal/[id]',
          params: { id: recovery.proposalId, from: 'Your race' },
        })
      }
    />
  )
}

/** The share button in the recap's header. */
export function ShareButton({ onPress }: { readonly onPress: () => unknown }) {
  return (
    <Pressable
      testID="share-race"
      accessibilityRole="button"
      accessibilityLabel="Share your result"
      accessibilityHint="Makes an image of your time against its Forecast to share"
      onPress={() => void onPress()}
      className="size-11 items-center justify-center active:opacity-70"
    >
      <Icon name="share" size={20} colorClassName="accent-accent" />
    </Pressable>
  )
}

/** Home's card for the newest race: its recap while that holds, then what comes next; left out with neither. */
export function HomeRaceRecap() {
  const today = dayOf(useToday())
  const shown = homeRace(useLiveQuery(readRaceInputs, RACE_TABLES), today)
  if (shown === undefined) return null
  return (
    <Pressable
      testID="home-race-recap"
      accessibilityRole="button"
      accessibilityLabel={`${shown.caption}. ${shown.title}. ${shown.detail}`}
      accessibilityHint="Opens your race"
      onPress={() =>
        router.push({
          pathname: '/race/[id]',
          params: { id: shown.goalEventId },
        })
      }
      className="flex-row items-center gap-3 rounded-2xl border border-border p-4 active:opacity-70"
    >
      <View className="flex-1 gap-0.5">
        <Text variant="caption">{shown.caption}</Text>
        <Text variant="heading" accessibilityRole="none">
          {shown.title}
        </Text>
        <Text variant="caption">{shown.detail}</Text>
      </View>
      <Icon name="forward" size={18} colorClassName="accent-muted" />
    </Pressable>
  )
}
