import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { updateState } from '@/db/schema'
import { useToday } from '@/format/today'
import {
  bestsOf,
  type BestsSport,
  latestNew,
  powerCurveOf,
  sportsWithBests,
} from '@/progress/bests'
import { BESTS_TABLES, readBestsActivities } from '@/progress/bests-rows'
import { BestRows, NewBestCard, PowerCurveChart } from '@/progress/bests-view'
import { SectionScreen } from '@/progress/section-screen'
import { SegmentedControl } from '@/ui/segmented-control'
import { Text } from '@/ui/text'
import { NotYet } from '@/update/not-yet'
import { screenState } from '@/update/screen-state'

const readUpdate = (db: Database) => db.select().from(updateState).get()

const UPDATE_TABLES = [updateState]

const SPORT_NAMES: Record<BestsSport, string> = { run: 'Run', ride: 'Ride' }

const choose = (_: BestsSport | undefined, next: BestsSport) => next

/** Progress's Bests section: the athlete's fastest runs and most powerful rides over the last 12 months, with each new one marked. */
export default function BestsScreen() {
  const activities = useLiveQuery(readBestsActivities, BESTS_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const now = useToday()
  const [picked, pick] = useActionState(choose, undefined)

  const bests = {
    run: bestsOf(activities, 'run', now),
    ride: bestsOf(activities, 'ride', now),
  }
  const sports = sportsWithBests(bests)
  // Opens on the sport of the newest new best, else on the first with any.
  const newestNew = latestNew([...bests.run, ...bests.ride])
  const sport =
    picked !== undefined && sports.includes(picked)
      ? picked
      : (newestNew?.sport ?? sports[0])
  const state = screenState(sport !== undefined, update)
  const fresh = sport === undefined ? undefined : latestNew(bests[sport])

  return (
    <SectionScreen section="bests">
      {state !== 'ready' || sport === undefined ? (
        <NotYet
          state={state === 'ready' ? 'empty' : state}
          empty={{
            title: 'No bests yet',
            message:
              'Your fastest runs over 400 m to a marathon, and your best ride power, show up here once TrainWise has measured them.',
          }}
        />
      ) : (
        <View className="gap-5">
          {sports.length > 1 ? (
            <SegmentedControl
              label="Sport"
              options={sports.map((each) => SPORT_NAMES[each])}
              value={SPORT_NAMES[sport]}
              onChange={(name) =>
                startTransition(() =>
                  pick(name === SPORT_NAMES.ride ? 'ride' : 'run')
                )
              }
            />
          ) : null}
          <NewBestCard bests={fresh === undefined ? [] : [fresh]} now={now} />
          {sport === 'ride' ? (
            <View className="gap-2">
              <Text variant="heading">Best power</Text>
              <PowerCurveChart
                thisYear={powerCurveOf(activities, now)}
                lastYear={powerCurveOf(activities, now, 1)}
              />
            </View>
          ) : null}
          <View className="gap-1">
            <Text variant="heading">Your bests</Text>
            <Text variant="caption">Over the last 12 months</Text>
            <BestRows bests={bests[sport]} now={now} />
          </View>
        </View>
      )}
    </SectionScreen>
  )
}
