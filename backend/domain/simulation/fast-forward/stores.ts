import type { InsightStore } from '@/domain/contexts/coaching/app/insights'
import type { Insight } from '@/domain/contexts/coaching/domain/insight'
import type { Proposal } from '@/domain/contexts/planning'
import type {
  AthletesSeasonPlans,
  MissedWorkoutPorts,
} from '@/domain/contexts/planning/app/ports'
import type { AthletesForecasts } from '@/domain/contexts/planning/app/forecasts'
import type { AthletesKeptWeeks } from '@/domain/contexts/planning/app/kept-weeks'
import type { KeptWeek } from '@/domain/contexts/planning/domain/kept-week'
import type { StoredForecast } from '@/domain/contexts/planning/domain/forecast'
import type { ProposalAnswer } from '@/domain/contexts/planning/domain/proposal'
import type { SeasonPlanVersion } from '@/domain/contexts/planning/domain/season-plan'
import {
  daysDecidedBy,
  keyedWorkoutsOf,
  plannedDaysOf,
} from '@/domain/contexts/planning/domain/workouts'
import type { ApprovalPorts } from '@/domain/contexts/planning/app/ports'
import type {
  AthletesMatches,
  AthletesQuestions,
  MissedReason,
  MissedWorkout,
  StoredActivityToMatch,
} from '@/domain/contexts/training/app/ports'
import type { Match } from '@/domain/contexts/training/domain/match'
import type {
  PlannedDay,
  WorkoutsPlanned,
} from '@/domain/contexts/training/domain/workout'
import type { CheckInStore } from '@/domain/contexts/wellness/app/check-ins'
import type {
  ReadinessStore,
  StoredReadiness,
} from '@/domain/contexts/wellness/app/readiness'

/**
 * Where the planning context keeps a season's Versions and Proposals, and
 * reads back the days an approved plan decides: in memory for a run in
 * seconds, or Postgres, to show the two agree.
 */
export interface PlanningStore {
  readonly seasonPlans: AthletesSeasonPlans
  readonly proposals: MissedWorkoutPorts['proposals']
  readonly workoutsPlanned: WorkoutsPlanned
  readonly daysPlanned: ApprovalPorts['daysPlanned']
}

// UUIDs and ISO dates order as plain text, whatever the locale.
const order = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

const byDraftedAt = (
  a: { readonly draftedAt: Date; readonly id: string },
  b: { readonly draftedAt: Date; readonly id: string }
) => a.draftedAt.getTime() - b.draftedAt.getTime() || order(a.id, b.id)

/**
 * The planning context's ports kept in memory; `stamp` dates each row,
 * always later than the last. It is the simulated clock, where Postgres
 * stamps `clock_timestamp()`, the real one, so `draftedAt` and
 * `draftedSince` agree with Postgres on order, not on the day. The two
 * agree only because each use case narrows `draftedSince` by the days its
 * Proposals' reasons name; one that trusted the stamped day alone would not.
 */
export const inMemoryPlanning = (
  athleteId: string,
  stamp: () => Date
): PlanningStore => {
  const versions: SeasonPlanVersion[] = []
  // Last approved last.
  const approvals: string[] = []
  const proposals: Proposal[] = []
  const answers = new Map<string, ProposalAnswer>()
  const plannedDays = new Map<string, PlannedDay[]>()
  const find = (id: string) => versions.find((each) => each.id === id) ?? null
  // Every day of a Version, worked out once, since a Version never changes.
  const daysOf = (version: SeasonPlanVersion) => {
    const known = plannedDays.get(version.id)
    if (known !== undefined) return known
    const made = plannedDaysOf(
      athleteId,
      version.plan,
      version.plan.startsOn,
      version.plan.phases.at(-1)?.endsOn ?? version.plan.startsOn
    )
    plannedDays.set(version.id, made)
    return made
  }
  // Each approved Version that decides some of the days, with the days it decides.
  const decided = (from: string, until: string) =>
    daysDecidedBy(
      approvals.toReversed().flatMap((id) => {
        const version = find(id)
        return version === null
          ? []
          : [
              {
                id,
                startsOn: version.plan.startsOn,
                endsOn: version.plan.phases.at(-1)?.endsOn ?? null,
              },
            ]
      }),
      from,
      until
    ).flatMap((each) => {
      const version = find(each.id)
      return version === null ? [] : [{ ...each, version }]
    })
  const withAnswer = (proposal: Proposal) => ({
    ...proposal,
    answer: answers.get(proposal.id) ?? null,
  })
  return {
    seasonPlans: {
      lock: async () => {},
      find: async (id) => find(id),
      current: async () => {
        const id = approvals.at(-1)
        return id === undefined ? null : find(id)
      },
      newest: async () => versions.toSorted(byDraftedAt).at(-1) ?? null,
      add: async (version) => {
        if (find(version.id) !== null)
          throw new Error(`Version ${version.id} is taken.`)
        versions.push({ ...version, draftedAt: stamp() })
      },
      approve: async (id) => {
        stamp()
        approvals.push(id)
      },
      // A Synthetic Athlete accepts every Draft, so it never declines one.
      decline: async () => {},
      declinedAt: async () => null,
      standingDecline: async () => null,
    },
    proposals: {
      find: async (id) => {
        const proposal = proposals.find((each) => each.id === id)
        return proposal === undefined ? null : withAnswer(proposal)
      },
      add: async (proposal) => {
        if (proposals.some((each) => each.id === proposal.id))
          throw new Error(`Proposal ${proposal.id} is taken.`)
        proposals.push({ ...proposal, draftedAt: stamp() })
      },
      waiting: async (draftedAgainstId) =>
        proposals
          .filter(
            (each) =>
              each.draftedAgainstId === draftedAgainstId &&
              !answers.has(each.id)
          )
          .toSorted(byDraftedAt),
      answer: async (id, answer) => {
        if (answers.has(id)) throw new Error(`Proposal ${id} was answered.`)
        answers.set(id, answer)
      },
      draftedSince: async (day) =>
        proposals
          .filter(
            (each) => each.draftedAt.getTime() >= Date.parse(`${day}T00:00:00Z`)
          )
          .toSorted(byDraftedAt)
          .map(withAnswer),
    },
    workoutsPlanned: async (from, until) =>
      decided(from, until)
        .flatMap(({ version, from: first, until: last }) =>
          daysOf(version).filter(({ date }) => first <= date && date <= last)
        )
        .toSorted((a, b) => order(a.date, b.date)),
    // As the planning context's daysPlannedBetween reads them.
    daysPlanned: async (from, until) =>
      decided(from, until).flatMap(({ version, from: first, until: last }) => {
        const keyed = keyedWorkoutsOf(version.plan)
        return daysOf(version)
          .filter(({ date }) => first <= date && date <= last)
          .map(({ date }) => ({
            date,
            workouts: keyed.filter(({ workout }) => workout.date === date),
          }))
      }),
  }
}

type Missed = MissedWorkout & { readonly reasons: readonly MissedReason[] }

/**
 * The training context's matching kept in memory. The Synthetic Athlete never
 * answers an Activity, so nothing here is an Athlete's answer, and no
 * Activity Question is asked.
 */
export const inMemoryMatching = () => {
  const activities: Omit<StoredActivityToMatch, 'match'>[] = []
  const matches = new Map<string, Match>()
  const missed = new Map<string, Missed>()
  // What matching announced, in order, as the `workout missed` and `workout no longer missed` messages.
  let announced: { readonly missed: boolean; readonly workout: Missed }[] = []
  const matchesPort: AthletesMatches = {
    lock: async () => {},
    activitiesOn: async (from, until) =>
      activities
        .filter(({ day }) => from <= day && day <= until)
        .map((activity) => ({
          ...activity,
          match: matches.get(activity.id) ?? null,
        })),
    activity: async (id) => {
      const activity = activities.find((each) => each.id === id)
      return activity === undefined
        ? null
        : { ...activity, match: matches.get(id) ?? null }
    },
    answeredWorkouts: async () => new Set(),
    doneAs: async (workoutId) =>
      [...matches].find(
        ([, match]) => 'workoutId' in match && match.workoutId === workoutId
      )?.[0] ?? null,
    save: async (next) => {
      let changed = 0
      for (const [id, match] of next) {
        if (JSON.stringify(matches.get(id)) === JSON.stringify(match)) continue
        matches.set(id, match)
        changed += 1
      }
      return changed
    },
    answer: async (activityId, match) => {
      matches.set(activityId, match)
    },
    rematch: async () => {},
    markMissed: async (from, until, marked) => {
      const kept = new Set(marked.map(({ workoutId }) => workoutId))
      for (const [id, workout] of [...missed])
        if (from <= workout.date && workout.date <= until && !kept.has(id)) {
          missed.delete(id)
          announced.push({ missed: false, workout })
        }
      for (const workout of marked) {
        if (missed.has(workout.workoutId)) continue
        const stored = { ...workout, reasons: [] }
        missed.set(workout.workoutId, stored)
        announced.push({ missed: true, workout: stored })
      }
    },
    unmarkMissed: async (workoutId) => {
      const workout = missed.get(workoutId)
      if (workout === undefined) return
      missed.delete(workoutId)
      announced.push({ missed: false, workout })
    },
  }
  const questions: AthletesQuestions = {
    ask: async () => 0,
    withdraw: async () => {},
    find: async () => null,
    hasActivity: async () => false,
    answer: async () => false,
  }
  return {
    matches: matchesPort,
    questions,
    record: (activity: Omit<StoredActivityToMatch, 'match'>) => {
      activities.push(activity)
    },
    /** What matching announced since this was last asked. */
    takeAnnounced: () => {
      const taken = announced
      announced = []
      return taken
    },
    missedBetween: (from: string, until: string): Missed[] =>
      [...missed.values()]
        .filter(({ date }) => from <= date && date <= until)
        .toSorted(
          (a, b) => order(a.date, b.date) || order(a.workoutId, b.workoutId)
        ),
    noteMissed: (workoutId: string, reasons: readonly MissedReason[]) => {
      const workout = missed.get(workoutId)
      if (workout !== undefined) missed.set(workoutId, { ...workout, reasons })
    },
    /** The Workouts on these days an Activity carried out, by their IDs. */
    doneBetween: (from: string, until: string): Set<string> =>
      new Set(
        [...matches.values()].flatMap((match) =>
          match.status === 'matched' &&
          from <= match.workoutDate &&
          match.workoutDate <= until
            ? [match.workoutId]
            : []
        )
      ),
    /** The Workouts on these days an Activity carried out in full, by their IDs. */
    completedBetween: (from: string, until: string): Set<string> =>
      new Set(
        [...matches.values()].flatMap((match) =>
          match.status === 'matched' &&
          match.comparison.completion === 'completed' &&
          from <= match.workoutDate &&
          match.workoutDate <= until
            ? [match.workoutId]
            : []
        )
      ),
    doneOn: (day: string): boolean =>
      [...matches.values()].some(
        (match) =>
          (match.status === 'matched' || match.status === 'replaced') &&
          match.workoutDate === day
      ),
  }
}

/** The wellness context's stored Readiness and Check-ins, kept in memory. */
export const inMemoryWellness = () => {
  const readiness = new Map<string, StoredReadiness>()
  const checkIns = new Map<
    string,
    Awaited<ReturnType<CheckInStore['decide']>>
  >()
  const store: ReadinessStore = {
    storedOn: async (day) => readiness.get(day),
    store: async ({ engineInput: _input, ...stored }) => {
      readiness.set(stored.day, stored)
    },
  }
  const checkInStore: CheckInStore = {
    on: async (day) => checkIns.get(day),
    decide: async ({ engineVersion: _version, ...decided }) => {
      const kept = checkIns.get(decided.day) ?? decided
      checkIns.set(decided.day, kept)
      return kept
    },
    answer: async (day, answers) => {
      const kept = checkIns.get(day)
      if (kept !== undefined) checkIns.set(day, { ...kept, answers })
    },
  }
  return {
    store,
    checkIns: checkInStore,
    /** Each morning's judgement from `from` to `to`, both included. */
    judgedBetween: (from: string, to: string) =>
      [...readiness.values()]
        .filter(({ day }) => from <= day && day <= to)
        .map(({ day, readiness: { judgement } }) => ({ day, judgement })),
  }
}

/** The planning context's Forecasts kept in memory, one per Goal Event and week. */
export const inMemoryForecasts = () => {
  const kept = new Map<string, StoredForecast>()
  const forecasts: AthletesForecasts = {
    store: async (worked) => {
      for (const each of worked)
        kept.set(`${each.goalEventId}:${each.weekOf}`, each)
    },
    keepOnly: async (goalEventIds) => {
      for (const [key, each] of kept)
        if (!goalEventIds.includes(each.goalEventId)) kept.delete(key)
    },
  }
  return {
    forecasts,
    onDay: (day: string): StoredForecast[] =>
      [...kept.values()].filter((each) => each.day === day),
    /** Each Goal Event's latest Forecast and its weeks, oldest first, as the planning context reads them back. */
    latest: () => {
      const weeks = [...kept.values()].toSorted((a, b) =>
        order(a.weekOf, b.weekOf)
      )
      return [...new Set(weeks.map(({ goalEventId }) => goalEventId))].flatMap(
        (goalEventId) => {
          const own = weeks.filter((each) => each.goalEventId === goalEventId)
          const last = own.at(-1)
          return last === undefined
            ? []
            : [
                {
                  goalEventId,
                  forecast: last.forecast,
                  history: own.map(({ weekOf, forecast }) => ({
                    weekOf,
                    onTheDay:
                      forecast.kind === 'range' ? forecast.onTheDay : null,
                    today: forecast.kind === 'range' ? forecast.today : null,
                  })),
                },
              ]
        }
      )
    },
  }
}

/** The planning context's Kept Week judgements in memory, each kept once. */
export const inMemoryKeptWeeks = (): AthletesKeptWeeks => {
  const judged = new Map<string, KeptWeek>()
  return {
    lastJudged: async () =>
      [...judged.keys()].reduce<string | null>(
        (last, monday) => (last === null || monday > last ? monday : last),
        null
      ),
    keep: async (weeks) => {
      for (const week of weeks)
        if (!judged.has(week.weekOf)) judged.set(week.weekOf, week)
    },
  }
}

/** The coaching context's kept Insights, in memory. */
export const inMemoryInsights = (): InsightStore & {
  readonly all: () => Insight[]
} => {
  const kept = new Map<string, Insight>()
  return {
    all: () => [...kept.values()],
    keptSince: async (since) =>
      [...kept.values()].filter(
        ({ passedOn }) => passedOn === null || passedOn >= since
      ),
    apply: async (changes) => {
      for (const each of changes) {
        if (each.change === 'raise') {
          if (!kept.has(each.insight.id))
            kept.set(each.insight.id, each.insight)
          continue
        }
        const insight = kept.get(each.id)
        if (insight === undefined) continue
        kept.set(
          each.id,
          each.change === 'pass'
            ? { ...insight, passedOn: each.on }
            : each.change === 'reopen'
              ? { ...insight, passedOn: null, suggests: each.suggests }
              : { ...insight, suggests: each.suggests }
        )
      }
    },
  }
}
