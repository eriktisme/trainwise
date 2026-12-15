import type { GoalEvent } from '../domain/goal-event'
import { goalEvents } from './tables'

type Row = typeof goalEvents.$inferSelect

export const toGoalEvent = (row: Row): GoalEvent => ({
  id: row.id,
  name: row.name,
  date: row.date,
  sport: row.sport,
  distanceMeters: row.distanceMeters,
  climbingMeters: row.climbingMeters,
  courseType: row.courseType,
  priority: row.priority,
  minimumTarget:
    row.minimumTargetSeconds === null
      ? { kind: 'finish' }
      : { kind: 'time', seconds: row.minimumTargetSeconds },
  stretchTarget:
    row.stretchTargetSeconds === null
      ? null
      : { kind: 'time', seconds: row.stretchTargetSeconds },
})

export const toDetails = (event: GoalEvent) => ({
  name: event.name,
  date: event.date,
  sport: event.sport,
  distanceMeters: event.distanceMeters,
  climbingMeters: event.climbingMeters,
  courseType: event.courseType,
  priority: event.priority,
  minimumTargetSeconds:
    event.minimumTarget.kind === 'time' ? event.minimumTarget.seconds : null,
  stretchTargetSeconds: event.stretchTarget?.seconds ?? null,
})
