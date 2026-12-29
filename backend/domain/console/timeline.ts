import {
  type AuditWhy,
  TIMELINE_KINDS,
  type TimelineEvent,
  type TimelineKind,
  type TimelineTab,
  type TimelineWhat,
} from '@repo/contracts'
import { desc, eq } from 'drizzle-orm'

import {
  accountHistoryOf,
  revenueCatAccessEndedAtOf,
  timeZoneOf,
} from '@/domain/contexts/athletes'
import { turnCostsOf } from '@/domain/contexts/coaching'
import {
  proposalAnswersOf,
  proposalStandingsOf,
  versionStandingsOf,
} from '@/domain/contexts/planning'
import { PROVIDERS } from '@/domain/contexts/providers'
import { storedActivitiesOf } from '@/domain/contexts/training'
import type { ConsoleConnection, ConsoleScope } from '@/domain/db/connection'
import { dayIn, isoInstant, recordedZone } from '@/domain/platform/time-zone'

import { bounded } from './bounded'
import { shownConnectionsOf, shownDeliveriesOf } from './checks'
import { lookAt } from './look'
import { auditLines } from './tables'

/** The most events the Timeline lists, of everything and of each kind: more than another tab, so a busy week fits. */
export const MOST_EVENTS = 100

// One more than is shown, to know whether more exist.
const READ = MOST_EVENTS + 1

type Happened<Kind extends TimelineKind = TimelineKind> = Extract<
  TimelineWhat,
  { readonly kind: Kind }
> & { readonly at: Date }

const CONNECTION_BECAME = {
  'connection made': 'made',
  'connection lost': 'lost',
  'connection removed': 'removed',
} as const

const SUBSCRIPTION_BECAME = {
  'subscription started': 'started',
  'subscription renewed': 'renewed',
  'subscription plan changed': 'plan changed',
  'subscription renewal off': 'renewal off',
  'subscription renewal on': 'renewal on',
  'subscription ended': 'ended',
} as const

/*
 * Each reads its newest by the very time its events are listed under, at
 * least READ of them when it has that many, or the merged list would have
 * gaps nobody could see. So what has two times, such as a Proposal, is read
 * once by each.
 */
const SOURCES: {
  readonly [Kind in TimelineKind]: (
    scope: ConsoleScope,
    now: Date
  ) => Promise<Happened<Kind>[]>
} = {
  plan: async (scope) => {
    const versions = await versionStandingsOf(scope)
    const drafted = await proposalStandingsOf(scope, READ)
    const answered = await proposalAnswersOf(scope, READ)
    return [
      ...answered.map(({ answer, answeredAt }) => ({
        kind: 'plan' as const,
        of: 'proposal' as const,
        became: answer,
        at: answeredAt,
      })),
      ...versions.flatMap(({ madeBy, standing, draftedAt, answeredAt }) => {
        // Made by the Athlete accepting a Proposal or a Draft, which is listed itself.
        if (madeBy === 'proposal' || madeBy === 'kept draft') return []
        const event = { kind: 'plan' as const, of: madeBy }
        return [
          ...(answeredAt === null
            ? []
            : [
                {
                  ...event,
                  became:
                    standing === 'declined'
                      ? ('declined' as const)
                      : ('accepted' as const),
                  at: answeredAt,
                },
              ]),
          { ...event, became: 'drafted' as const, at: draftedAt },
        ]
      }),
      ...drafted.map(({ draftedAt }) => ({
        kind: 'plan' as const,
        of: 'proposal' as const,
        became: 'drafted' as const,
        at: draftedAt,
      })),
    ]
  },
  coach: async (scope) =>
    (await turnCostsOf(scope, READ)).map(({ askedAt, ...cost }) => ({
      kind: 'coach',
      ...cost,
      at: askedAt,
    })),
  activity: async (scope) =>
    (await storedActivitiesOf(scope, READ)).map(
      ({ storedAt, date, sport, status }) => ({
        kind: 'activity',
        date,
        sport,
        unmatched: status === 'unmatched',
        at: storedAt,
      })
    ),
  // The state read today is listed only where the history does not have it: from before it began, or still being sent.
  delivery: async (scope, now) => {
    const history = await accountHistoryOf(
      scope,
      ['delivery sent', 'delivery failed'],
      READ
    )
    const sent = history.flatMap(
      ({
        kind,
        provider,
        failure,
        deliveryDate: date,
        recordedAt,
      }): Happened<'delivery'>[] =>
        provider === null || date === null
          ? []
          : [
              {
                kind: 'delivery',
                provider,
                date,
                goalEvent: null,
                status: kind === 'delivery sent' ? 'sent' : 'failed',
                failure,
                wrong: kind === 'delivery failed',
                at: recordedAt,
              },
            ]
    )
    // A day may have two Workouts, so one that stands since before the other was recorded is not the same.
    const isRecorded = (stands: Happened<'delivery'>) =>
      history.some(
        ({ kind, provider, deliveryDate, recordedAt }) =>
          kind === `delivery ${stands.status}` &&
          provider === stands.provider &&
          deliveryDate === stands.date &&
          recordedAt <= stands.at
      )
    for (const provider of PROVIDERS)
      for (const { at, ...delivery } of await shownDeliveriesOf(
        scope,
        provider,
        now
      )) {
        const stands = {
          kind: 'delivery' as const,
          provider,
          ...delivery,
          at: new Date(at),
        }
        if (!isRecorded(stands)) sent.push(stands)
      }
    return sent
  },
  'sign-in': async (scope) =>
    (await accountHistoryOf(scope, ['signed in'], READ)).map(
      ({ happenedAt, recordedAt }) => ({
        kind: 'sign-in',
        at: happenedAt ?? recordedAt,
      })
    ),
  connection: async (scope) => {
    const history = (
      await accountHistoryOf(
        scope,
        ['connection made', 'connection lost', 'connection removed'],
        READ
      )
    ).flatMap(
      ({ kind, provider, happenedAt, recordedAt }): Happened<'connection'>[] =>
        provider === null
          ? []
          : [
              {
                kind: 'connection',
                provider,
                became: CONNECTION_BECAME[kind],
                at: happenedAt ?? recordedAt,
              },
            ]
    )
    const today = (await shownConnectionsOf(scope)).flatMap(
      ({ provider, connectedAt, lostAt }) => {
        const event = { kind: 'connection' as const, provider }
        return [
          ...(lostAt === null
            ? []
            : [{ ...event, became: 'lost' as const, at: new Date(lostAt) }]),
          { ...event, became: 'made' as const, at: new Date(connectedAt) },
        ]
      }
    )
    return [
      ...history,
      ...today.filter(
        (event) =>
          !history.some(
            ({ provider, became, at }) =>
              provider === event.provider &&
              became === event.became &&
              at.getTime() === event.at.getTime()
          )
      ),
    ]
  },
  subscription: async (scope, now) => {
    const history = (
      await accountHistoryOf(
        scope,
        [
          'subscription started',
          'subscription renewed',
          'subscription plan changed',
          'subscription renewal off',
          'subscription renewal on',
          'subscription ended',
        ],
        READ
      )
    ).map(({ kind, happenedAt, recordedAt }): Happened<'subscription'> => ({
      kind: 'subscription',
      became: SUBSCRIPTION_BECAME[kind],
      learned: happenedAt === null,
      at: happenedAt ?? recordedAt,
    }))
    const at = await revenueCatAccessEndedAtOf(scope, now)
    return at === null ||
      history.some(
        (event) =>
          event.became === 'ended' && event.at.getTime() === at.getTime()
      )
      ? history
      : [
          ...history,
          { kind: 'subscription', became: 'access ended', learned: false, at },
        ]
  },
  support: async ({ tx, athleteId }) =>
    (
      await tx
        .select({
          operator: auditLines.operator,
          action: auditLines.action,
          reason: auditLines.reason,
          ticketNumber: auditLines.ticketNumber,
          at: auditLines.at,
        })
        .from(auditLines)
        .where(eq(auditLines.athleteId, athleteId))
        .orderBy(desc(auditLines.at), desc(auditLines.id))
        .limit(READ)
    ).map((line) => ({ kind: 'support', ...line })),
}

/** Opens the Timeline tab of an Athlete's page. */
export const openTimelineTab = (
  connection: ConsoleConnection,
  operator: string,
  why: AuditWhy,
  athleteId: string
): Promise<TimelineTab | null> =>
  lookAt(
    connection,
    { ...why, operator, action: 'opened_timeline_tab', athleteId },
    async (scope) => {
      const now = new Date()
      const timeZone = await timeZoneOf(scope)
      const happened: Happened[] = []
      for (const kind of TIMELINE_KINDS)
        happened.push(...(await SOURCES[kind](scope, now)))
      const newestFirst = happened
        .toSorted((a, b) => b.at.getTime() - a.at.getTime())
        .map((event): TimelineEvent => ({
          ...event,
          at: isoInstant(event.at),
          day: dayIn(event.at, recordedZone(timeZone)),
        }))
      const of = (kind: TimelineKind) =>
        bounded(
          newestFirst.filter((event) => event.kind === kind),
          MOST_EVENTS
        )
      return {
        timeZone,
        events: {
          all: bounded(newestFirst, MOST_EVENTS),
          plan: of('plan'),
          coach: of('coach'),
          activity: of('activity'),
          delivery: of('delivery'),
          'sign-in': of('sign-in'),
          connection: of('connection'),
          subscription: of('subscription'),
          support: of('support'),
        },
      }
    }
  )
