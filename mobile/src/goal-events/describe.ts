import { count } from 'drizzle-orm'

import { goalEvents } from '@/db/schema'
import { formatDate, formatDistance } from '@/format/format'
import { sportLabel } from '@/ui/sport'

import { dayOf } from './form'
import type { GoalEventRow } from './rows'
import type { PhoneDatabase } from '@/update/update'

/** A Goal Event's line under its name, such as "4 October 2027 · Run 21.1 km". */
export const describeGoalEvent = (event: GoalEventRow): string =>
  `${formatDate(dayOf(event.date))} · ${sportLabel[event.sport]} ${formatDistance(event.distanceMeters)}`

/** How many Goal Events the Athlete has. */
export const countGoalEvents = (db: PhoneDatabase): number =>
  db.select({ count: count() }).from(goalEvents).get()?.count ?? 0

/** The count on Home's link, such as "2 events", or "None yet". */
export const describeGoalEventCount = (events: number): string =>
  events === 0 ? 'None yet' : events === 1 ? '1 event' : `${events} events`
