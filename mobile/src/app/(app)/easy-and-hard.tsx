import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { updateState } from '@/db/schema'
import { useToday } from '@/format/today'
import {
  MISSED_TABLES,
  readMissed,
  readSeasonPlans,
  SEASON_PLAN_TABLES,
} from '@/plan/rows'
import { rangeStart } from '@/analytics/hours'
import {
  cardShare,
  easyWeeks,
  readZonedSince,
  SHOWN_WEEKS,
  ZONED_TABLES,
} from '@/progress/easy-and-hard'
import { EasyShareCard, EasyWeeks } from '@/progress/easy-and-hard-view'
import { SectionScreen } from '@/progress/section-screen'
import { NotYet } from '@/update/not-yet'
import { screenState } from '@/update/screen-state'
import { View } from 'react-native'

const readUpdate = (db: Database) => db.select().from(updateState).get()

const UPDATE_TABLES = [updateState]

/** Progress's Easy and hard section: how each week split between easy, steady and hard, against the plan. */
export default function EasyAndHardScreen() {
  const today = useToday()
  const zoned = useLiveQuery(
    readZonedSince(rangeStart(SHOWN_WEEKS, today)),
    ZONED_TABLES
  )
  const plans = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  const missed = useLiveQuery(readMissed, MISSED_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const weeks = easyWeeks(
    zoned,
    plans.current,
    SHOWN_WEEKS,
    today,
    new Set(missed.keys())
  )
  const share = cardShare(weeks)
  const state = screenState(share !== undefined, update)
  return (
    <SectionScreen section="easy-and-hard">
      {state === 'ready' && share !== undefined ? (
        <View className="gap-5 pt-1">
          <EasyShareCard share={share} />
          <EasyWeeks weeks={weeks} today={today} />
        </View>
      ) : (
        <NotYet
          state={state === 'ready' ? 'empty' : state}
          empty={{
            title: 'No time in zones yet',
            message:
              'How your runs and rides split between easy, steady and hard shows up here once they come in with heart rate, pace or power.',
          }}
        />
      )}
    </SectionScreen>
  )
}
