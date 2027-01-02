import { Athlete } from '@repo/contracts'
import { useLocalSearchParams } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { callApi } from '@/api/client'
import { lookDaysAhead } from '@/api/test-days-ahead'
import { actOffline, actUnreachable } from '@/api/test-offline'
import { useDatabase } from '@/db/context'
import { ChangesNotice } from '@/outbox/changes-notice'
import { newId, saveChange } from '@/outbox/send'
import { updateNow } from '@/update/background'
import { Button } from '@/ui/button'
import { Screen } from '@/ui/screen'
import { Text } from '@/ui/text'

const askAthleteId = async () => {
  const me = await callApi('/v1/me', Athlete)
  return me.ok ? me.data.id : 'TrainWise did not answer'
}

/*
 * Saves a change that does nothing, so the outbox can be tried before any
 * screen makes real changes. Development builds only, like the gallery:
 * `src/providers/connected-stack.tsx` guards it with `__DEV__`, and only the
 * local API accepts the noop, draftTestProposal, planTestWorkoutToday,
 * judgeTestWeek, raceTestGoalEvent and seedTestSeason Commands, and the
 * header that looks days ahead. Acting without a connection, or as if TrainWise never answered, stays on the phone.
 */
export default function TryAChange() {
  const db = useDatabase()
  // The end-to-end run's host that never answers, whose port only it knows.
  const { silent } = useLocalSearchParams<{ silent?: string }>()
  const [athleteId, showAthleteId] = useActionState(askAthleteId, undefined)
  const save = (outcome: 'accept' | 'refuse') =>
    saveChange(db, { name: 'noop', payload: { outcome } })

  return (
    // Opened by a link over whichever tab was open, so the link back names Home and goes there.
    <Screen title="Try a change" back="Home" backTo="/">
      <Text>
        Each button saves a change on this phone at once, and sends it when
        TrainWise can be reached.
      </Text>
      {/* Above the buttons, as on Home and Plan, since they run past the fold. */}
      <ChangesNotice />
      <View className="gap-3">
        <Button label="Save a change" onPress={() => save('accept')} />
        <Button
          label="Save a change TrainWise refuses"
          onPress={() => save('refuse')}
          variant="outline"
        />
      </View>
      <Button
        label="Propose a change to my plan"
        variant="outline"
        onPress={() => {
          saveChange(db, {
            name: 'draftTestProposal',
            payload: { id: newId() },
          })
          // An Update sends first, then brings the Proposal TrainWise drafted.
          return updateNow(db)
        }}
      />
      <Button
        testID="propose-test-exercises"
        label="Propose new exercises for a strength session"
        variant="outline"
        onPress={() => {
          saveChange(db, {
            name: 'draftTestProposal',
            payload: { id: newId(), exercises: true },
          })
          return updateNow(db)
        }}
      />
      <Button
        testID="propose-test-time-off"
        label="Propose training on a day of time off"
        variant="outline"
        onPress={() => {
          saveChange(db, {
            name: 'draftTestProposal',
            payload: { id: newId(), timeOff: true },
          })
          return updateNow(db)
        }}
      />
      <Button
        testID="propose-test-threshold-test"
        label="Propose a threshold test"
        variant="outline"
        onPress={() => {
          saveChange(db, {
            name: 'draftTestProposal',
            payload: { id: newId(), thresholdTest: true },
          })
          return updateNow(db)
        }}
      />
      <Button
        testID="plan-test-workout-today"
        label="Plan a run or ride today"
        variant="outline"
        onPress={() => {
          saveChange(db, {
            name: 'planTestWorkoutToday',
            payload: { id: newId() },
          })
          return updateNow(db)
        }}
      />
      <Button
        testID="plan-test-hard-workout-today"
        label="Plan a hard or long run or ride today"
        variant="outline"
        onPress={() => {
          saveChange(db, {
            name: 'planTestWorkoutToday',
            payload: { id: newId(), hardOrLong: true },
          })
          return updateNow(db)
        }}
      />
      <Button
        testID="judge-test-week-kept"
        label="Judge last week kept"
        variant="outline"
        onPress={() => {
          saveChange(db, { name: 'judgeTestWeek', payload: { kept: true } })
          return updateNow(db)
        }}
      />
      <Button
        testID="judge-test-week-not-kept"
        label="Judge last week not kept"
        variant="outline"
        onPress={() => {
          saveChange(db, { name: 'judgeTestWeek', payload: { kept: false } })
          return updateNow(db)
        }}
      />
      <Button
        testID="race-test-goal-event"
        label="Race a goal event today, inside its forecast"
        variant="outline"
        onPress={() => {
          saveChange(db, {
            name: 'raceTestGoalEvent',
            payload: { id: newId() },
          })
          return updateNow(db)
        }}
      />
      <Button
        testID="race-test-goal-event-slower"
        label="Race a goal event today, slower than its forecast"
        variant="outline"
        onPress={() => {
          saveChange(db, {
            name: 'raceTestGoalEvent',
            payload: { id: newId(), slower: true },
          })
          return updateNow(db)
        }}
      />
      <Button
        testID="seed-test-season"
        label="Give me a season with a month of my plan behind me"
        variant="outline"
        onPress={() => {
          saveChange(db, { name: 'seedTestSeason', payload: {} })
          return updateNow(db)
        }}
      />
      <Button
        testID="show-athlete-id"
        label="Show my athlete ID"
        variant="outline"
        onPress={() => startTransition(showAthleteId)}
      />
      {athleteId === undefined ? null : (
        <Text testID="athlete-id">{athleteId}</Text>
      )}
      <Button
        testID="look-a-month-ahead"
        label="Notice what a month from now brings"
        variant="outline"
        onPress={() => {
          lookDaysAhead(30)
          return updateNow(db)
        }}
      />
      <Button
        testID="act-offline"
        label="Act as if there were no connection"
        variant="outline"
        onPress={() => actOffline(true)}
      />
      {silent === undefined ? null : (
        <Button
          testID="act-unreachable"
          label="Act as if TrainWise never answered"
          variant="outline"
          onPress={() => actUnreachable(silent)}
        />
      )}
      <Button
        testID="act-online"
        label="Reach TrainWise again"
        variant="outline"
        onPress={() => {
          actOffline(false)
          actUnreachable(undefined)
          return updateNow(db)
        }}
      />
    </Screen>
  )
}
