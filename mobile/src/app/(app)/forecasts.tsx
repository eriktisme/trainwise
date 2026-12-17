import { goalEvents } from '@/db/schema'
import { useLiveQuery } from '@/db/live-query'
import { ForecastRows } from '@/forecast/forecast-rows'
import { FORECAST_TABLES, readForecastStates } from '@/forecast/rows'
import { readGoalEvents } from '@/goal-events/rows'
import { SectionScreen } from '@/progress/section-screen'
import { useToday } from '@/time-off/today'
import { EmptyState } from '@/ui/states'

const GOAL_EVENT_TABLES = [goalEvents]

/** Progress's Forecasts section: the Goal Events still ahead, each opening its Forecast, as on the Goal Events screen. */
export default function ForecastsScreen() {
  const today = useToday()
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES).filter(
    ({ date }) => date >= today
  )
  const forecasts = useLiveQuery(readForecastStates, FORECAST_TABLES)
  return (
    <SectionScreen section="forecasts">
      {events.length === 0 ? (
        <EmptyState
          title="No goal events ahead"
          message="Each goal event you add shows its Forecast here."
        />
      ) : (
        <ForecastRows events={events} forecasts={forecasts} from="Forecasts" />
      )}
    </SectionScreen>
  )
}
