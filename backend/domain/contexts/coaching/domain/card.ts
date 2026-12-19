import { CoachCard, type Target } from '@repo/contracts'
import { z } from 'zod'

import type { CalledTool } from './turn'

/*
 * A card is built from what a tool already answered the Coach in the same
 * turn, never from the Coach's words, so the card and the answer come from
 * one source. Each schema reads only what the card needs from the tool's
 * answer as `display.ts` shows it.
 */

/** Which card the Coach asks to show, and of what. */
export interface ShowCard {
  readonly card: 'week' | 'workout' | 'readiness' | 'forecast'
  readonly day?: string | undefined
  readonly activityId?: string | undefined
  readonly goalEventId?: string | undefined
}

const Value = z.object({ value: z.number() })
const Day = z.object({ date: z.iso.date() })
const Verdict = z.enum(['under', 'on-target', 'over'])
const Amount = z.object({ planned: Value, done: Value, verdict: Verdict })
const InBand = z.object({
  planned: z.object({ low: z.number(), high: z.number() }),
  done: Value,
  verdict: Verdict,
})

const WeekRead = z.object({
  today: Day,
  phase: z.object({ kind: z.string() }),
  week: z.object({
    startsOn: Day,
    endsOn: Day,
    planBeginsOn: Day.optional(),
    trainingLoad: Value,
    minutes: Value,
    inPhase: z.object({ week: z.int(), of: z.int() }),
  }),
  workouts: z.array(
    z.object({
      id: z.string(),
      date: Day,
      sport: z.string(),
      kind: z.string(),
      template: z.string().optional(),
      minutes: Value.optional(),
      status: z.string(),
    })
  ),
  done: z.object({
    activities: z.array(
      z.object({
        id: z.string(),
        sport: z.string(),
        date: Day,
        duration: Value,
        distance: Value.nullable(),
        workoutId: z.string().nullable(),
        completion: z.string().nullable(),
      })
    ),
    totals: z.object({ trainingLoad: Value, duration: Value }),
  }),
})

const ActivitiesRead = z.object({
  activities: z.array(
    z.object({
      id: z.string(),
      sport: z.string(),
      started: Day,
      effort: z.number().nullable(),
      match: z
        .object({
          workoutId: z.string().optional(),
          comparison: z
            .object({
              completion: z.enum(['completed', 'partly-completed']),
              time: Amount.nullable(),
              trainingLoad: Amount.nullable(),
              steps: z
                .array(
                  z.object({
                    kind: z.enum([
                      'warm-up',
                      'work',
                      'recovery',
                      'cool-down',
                      'steady',
                    ]),
                    time: Amount.nullable(),
                    trainingLoad: Amount.nullable(),
                    pace: InBand.nullable(),
                    power: InBand.nullable(),
                    heartRate: InBand.nullable(),
                  })
                )
                .nullable(),
            })
            .optional(),
        })
        .nullable(),
    })
  ),
})

const ConditionRead = z.object({
  readiness: z
    .object({
      day: Day,
      judgement: z.string().nullable(),
      reasons: z.array(
        z.object({
          code: z.string(),
          params: z.record(z.string(), z.union([z.string(), z.number()])),
        })
      ),
      parts: z.array(
        z.object({
          part: z.string(),
          value: Value.nullable(),
          usualRange: z
            .object({ low: z.number(), high: z.number() })
            .nullable(),
          position: z.string().nullable(),
          quality: z.string(),
        })
      ),
    })
    .nullable(),
})

const Range = z.object({
  fastestSeconds: z.number(),
  likelySeconds: z.number(),
  slowestSeconds: z.number(),
})
const TargetRead = z.union([
  z.object({ kind: z.literal('finish') }),
  z.object({ kind: z.literal('time'), time: Value }),
])
const ForecastsRead = z.array(
  z.object({
    goalEvent: z.object({
      id: z.string(),
      name: z.string().optional(),
      date: Day.optional(),
      priority: z.string().optional(),
      sport: z.enum(['running', 'cycling']).optional(),
      minimumTarget: TargetRead.optional(),
      stretchTarget: TargetRead.nullable().optional(),
    }),
    workedOutOn: Day,
    confidence: z.string(),
    today: Range.nullable().optional(),
    onTheDay: Range.nullable().optional(),
    targets: z
      .array(z.object({ which: z.string(), outlook: z.string() }))
      .optional(),
    gaps: z.array(
      z.object({
        code: z.string(),
        params: z.record(z.string(), z.union([z.number(), z.string()])),
      })
    ),
  })
)

// Each answer a tool gave in the turn that reads as `schema`, newest first.
const answersOf = <T>(
  calls: readonly CalledTool[],
  tool: string,
  schema: z.ZodType<T>
): T[] =>
  calls.toReversed().flatMap(({ name, result }) => {
    if (name !== tool || typeof result !== 'string') return []
    try {
      const read = schema.safeParse(JSON.parse(result))
      return read.success ? [read.data] : []
    } catch {
      return []
    }
  })

const pair = (each: z.infer<typeof Amount> | null) =>
  each === null
    ? null
    : {
        planned: each.planned.value,
        done: each.done.value,
        verdict: each.verdict,
      }

const band = (each: z.infer<typeof InBand> | null) =>
  each === null
    ? null
    : {
        low: each.planned.low,
        high: each.planned.high,
        done: each.done.value,
        verdict: each.verdict,
      }

const asTarget = (each: z.infer<typeof TargetRead>): Target =>
  each.kind === 'finish'
    ? each
    : { kind: 'time', seconds: Math.round(each.time.value) }

const weekCard = (asked: ShowCard, calls: readonly CalledTool[]) => {
  const read = answersOf(calls, 'week', WeekRead).find(({ week, today }) => {
    const day = asked.day ?? today.date
    return week.startsOn.date <= day && day <= week.endsOn.date
  })
  if (read === undefined) return null
  return {
    kind: 'week',
    startsOn: read.week.startsOn.date,
    endsOn: read.week.endsOn.date,
    covers: {
      from: read.week.planBeginsOn?.date ?? read.week.startsOn.date,
      until: read.week.endsOn.date,
    },
    phase: {
      kind: read.phase.kind,
      week: read.week.inPhase.week,
      of: read.week.inPhase.of,
    },
    planned: {
      minutes: read.week.minutes.value,
      trainingLoad: read.week.trainingLoad.value,
    },
    done: {
      seconds: read.done.totals.duration.value,
      trainingLoad: read.done.totals.trainingLoad.value,
    },
    workouts: read.workouts.map((each) => ({
      id: each.id,
      date: each.date.date,
      sport: each.sport,
      kind: each.kind,
      template: each.template ?? null,
      minutes: each.minutes?.value ?? null,
      status: each.status,
    })),
    activities: read.done.activities.map((each) => ({
      id: each.id,
      date: each.date.date,
      sport: each.sport,
      seconds: each.duration.value,
      distanceMeters: each.distance?.value ?? null,
      workoutId: each.workoutId,
      // One the plan did not hold has nothing to fall short of.
      asWritten: each.workoutId === null || each.completion === 'completed',
    })),
  }
}

const workoutCard = (asked: ShowCard, calls: readonly CalledTool[]) => {
  for (const read of answersOf(calls, 'activities', ActivitiesRead)) {
    const found = read.activities.find(({ id }) => id === asked.activityId)
    if (found === undefined) continue
    const comparison = found.match?.comparison
    const workoutId = found.match?.workoutId
    if (comparison === undefined || workoutId === undefined) return null
    return {
      kind: 'workout',
      activityId: found.id,
      workoutId,
      date: found.started.date,
      sport: found.sport,
      effort: found.effort,
      comparison: {
        completion: comparison.completion,
        time: pair(comparison.time),
        trainingLoad: pair(comparison.trainingLoad),
        steps:
          comparison.steps?.map((step) => ({
            kind: step.kind,
            time: pair(step.time),
            pace: band(step.pace),
            power: band(step.power),
            heartRate: band(step.heartRate),
            trainingLoad: pair(step.trainingLoad),
          })) ?? null,
      },
    }
  }
  return null
}

const readinessCard = (calls: readonly CalledTool[]) => {
  const readiness = answersOf(calls, 'condition', ConditionRead)[0]?.readiness
  if (readiness === undefined || readiness === null) return null
  return {
    kind: 'readiness',
    day: readiness.day.date,
    judgement: readiness.judgement,
    reasons: readiness.reasons,
    parts: readiness.parts.map((part) => ({
      part: part.part,
      value: part.value?.value ?? null,
      usualRange: part.usualRange,
      position: part.position,
      quality: part.quality,
    })),
  }
}

const forecastCard = (asked: ShowCard, calls: readonly CalledTool[]) => {
  for (const read of answersOf(calls, 'forecast', ForecastsRead)) {
    const found = read.find(
      ({ goalEvent }) => goalEvent.id === asked.goalEventId
    )
    if (found === undefined) continue
    const { goalEvent } = found
    if (
      goalEvent.name === undefined ||
      goalEvent.date === undefined ||
      goalEvent.priority === undefined ||
      goalEvent.sport === undefined
    )
      return null
    // Each Target with its outlook, as the tool paired them by which one it is.
    const targetOf = (which: string) =>
      which === 'stretch' ? goalEvent.stretchTarget : goalEvent.minimumTarget
    return {
      kind: 'forecast',
      goalEventId: goalEvent.id,
      name: goalEvent.name,
      date: goalEvent.date.date,
      sport: goalEvent.sport,
      priority: goalEvent.priority,
      workedOutOn: found.workedOutOn.date,
      confidence: found.confidence,
      today: found.today ?? null,
      onTheDay: found.onTheDay ?? null,
      targets: (found.targets ?? []).flatMap(({ which, outlook }) => {
        const target = targetOf(which)
        return target == null
          ? []
          : [{ which, target: asTarget(target), outlook }]
      }),
      gaps: found.gaps,
    }
  }
  return null
}

/** What the Coach must read first for each card, in words it reads when none could be built. */
export const READ_FIRST = {
  week: 'call week for that day first',
  workout:
    'call activities for that Activity’s day first; only an Activity matched to a Workout has a card',
  readiness:
    'call condition first; only a day with a Readiness judgement has a card',
  forecast: 'call forecast for that Goal Event first',
} as const

/**
 * The card the Coach asked for, built from the newest answer in the turn
 * that holds it, or null when no tool answered it in this turn.
 */
export const cardFrom = (
  asked: ShowCard,
  calls: readonly CalledTool[]
): CoachCard | null => {
  const built =
    asked.card === 'week'
      ? weekCard(asked, calls)
      : asked.card === 'workout'
        ? workoutCard(asked, calls)
        : asked.card === 'readiness'
          ? readinessCard(calls)
          : forecastCard(asked, calls)
  if (built === null) return null
  // Checked against the contract, so an answer the phone could not read never becomes a card.
  const card = CoachCard.safeParse(built)
  return card.success ? card.data : null
}
