import { useLiveQuery } from '@/db/live-query'
import { GOAL_EVENT_TABLES, readGoalEvents } from '@/goal-events/rows'
import { readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { useToday } from '@/time-off/today'
import {
  PAIN_REPORT_TABLES,
  SENT_PAIN_TABLES,
  readPainReports,
  readSentPain,
} from '@/pain/rows'

import { raceConfirm, showsToday } from './race-week'
import { RACE_WEEK_TABLES, readRaceWeeks } from './rows'

/** Whether pain covers this Goal Event's day in its Race Week now, as the Race week screen asks about it, so its Forecast leaves the stretch Target out. */
export function useRacePain(goalEventId: string): boolean {
  const today = useToday()
  const weeks = useLiveQuery(readRaceWeeks, RACE_WEEK_TABLES)
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const pains = useLiveQuery(readPainReports, PAIN_REPORT_TABLES)
  const sent = useLiveQuery(readSentPain, SENT_PAIN_TABLES)
  const week = weeks.find(
    (each) =>
      each.goalEventId === goalEventId &&
      showsToday(each, { events, timeOff }, today)
  )
  if (week === undefined) return false
  const sentIds = new Set(sent.map(({ id }) => id))
  return (
    raceConfirm(
      week.confirm,
      pains,
      new Set(pains.map(({ id }) => id).filter((id) => !sentIds.has(id))),
      week.date
    ) !== null
  )
}
