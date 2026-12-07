import type { ProviderActivity } from '@/domain/contexts/training'

import type { Permit } from '../domain/budget'
import type { StoredConnection } from '../domain/connection'
import {
  activityFromIntervals,
  FIRST_PAGE,
  type Import,
  type IntervalsActivity,
  type PageCursor,
  PAGE_SIZE,
  turnPage,
} from '../domain/import'
import type { Secrets } from './ports'

/** A Workflow's steps: each `do` runs until it succeeds, retried on its own, and is never run again once done. */
export interface Steps {
  readonly do: <T>(name: string, work: () => Promise<T>) => Promise<T>
  readonly sleep: (name: string, ms: number) => Promise<void>
}

/** Every request to Intervals.icu, from every Import at once, asks here first. */
export interface RequestBudget {
  readonly take: () => Promise<Permit>
  /** Holds every request back until then, after Intervals.icu answered 429. */
  readonly pauseUntil: (at: number) => Promise<void>
}

export type ActivitiesPage =
  | { readonly outcome: 'page'; readonly activities: IntervalsActivity[] }
  | { readonly outcome: 'rate limited'; readonly retryAfterMs: number }
  /** The token no longer works, such as after the Athlete removed TrainWise at Intervals.icu. */
  | { readonly outcome: 'refused' }
  | { readonly outcome: 'unavailable' }

export interface IntervalsActivitiesApi {
  readonly listActivities: (request: {
    readonly accessToken: string
    readonly providerAthleteId: string
    readonly newest: string | null
    readonly limit: number
  }) => Promise<ActivitiesPage>
}

/** The Import of the one Athlete the repository was made for. */
export interface AthletesImports {
  readonly find: () => Promise<Import | undefined>
  /** Starts the Import for a new Connection, in place of any earlier one. */
  readonly start: (connectedAt: Date) => Promise<void>
  readonly advance: (by: number, finishedAt: Date | null) => Promise<void>
  readonly fail: (at: Date) => Promise<void>
}

/** What one page needs, all in one transaction as the Athlete. */
export interface AthletesImportPorts {
  readonly athleteId: string
  /** The Athlete's Connection, held so that nobody can disconnect or replace it until the transaction ends. */
  readonly holdConnection: () => Promise<StoredConnection | undefined>
  readonly imports: AthletesImports
  readonly record: (activities: readonly ProviderActivity[]) => Promise<number>
}

export interface ImportPorts {
  readonly steps: Steps
  readonly budget: RequestBudget
  readonly intervals: IntervalsActivitiesApi
  readonly secrets: Secrets
  /** Answers undefined for an Athlete a job may not act for, such as a Synthetic Athlete. */
  readonly asAthlete: <T>(
    work: (athlete: AthletesImportPorts) => Promise<T>
  ) => Promise<T | undefined>
  readonly now: () => Date
}

/** How an Import ended; `stopped` means it was no longer wanted, such as after a disconnect. */
export type ImportEnd = 'done' | 'stopped' | 'failed'

type PageStep =
  | { readonly kind: 'wait'; readonly ms: number }
  | { readonly kind: 'next'; readonly cursor: PageCursor }
  | { readonly kind: 'end'; readonly end: ImportEnd }

/** A fault the step retries: Intervals.icu did not answer, so the page is asked for again. */
export class IntervalsUnavailable extends Error {
  constructor() {
    super('Intervals.icu did not answer a page of Activities.')
    this.name = 'IntervalsUnavailable'
  }
}

const isFor = (connectedAt: Date, at: Date | undefined) =>
  at !== undefined && at.getTime() === connectedAt.getTime()

/*
 * One transaction per page, holding the Connection through the request, so a
 * disconnect waits for at most one page and no request starts after it.
 */
const importPage = async (
  ports: ImportPorts,
  connectedAt: Date,
  cursor: PageCursor
): Promise<PageStep> => {
  const permit = await ports.budget.take()
  if (!permit.granted) return { kind: 'wait', ms: permit.waitMs }
  const step = await ports.asAthlete(async (athlete): Promise<PageStep> => {
    const connection = await athlete.holdConnection()
    const current = await athlete.imports.find()
    if (
      !isFor(connectedAt, connection?.connectedAt) ||
      !isFor(connectedAt, current?.connectedAt) ||
      connection === undefined ||
      current === undefined
    )
      return { kind: 'end', end: 'stopped' }
    if (current.status !== 'running') return { kind: 'end', end: 'stopped' }
    const accessToken = await ports.secrets
      .openToken(connection.sealedAccessToken, athlete.athleteId)
      .catch(() => undefined)
    if (accessToken === undefined) {
      await athlete.imports.fail(ports.now())
      return { kind: 'end', end: 'failed' }
    }
    const page = await ports.intervals.listActivities({
      accessToken,
      providerAthleteId: connection.providerAthleteId,
      newest: cursor.newest,
      limit: PAGE_SIZE,
    })
    if (page.outcome === 'unavailable') throw new IntervalsUnavailable()
    if (page.outcome === 'rate limited') {
      await ports.budget.pauseUntil(ports.now().getTime() + page.retryAfterMs)
      return { kind: 'wait', ms: page.retryAfterMs }
    }
    if (page.outcome === 'refused') {
      await athlete.imports.fail(ports.now())
      return { kind: 'end', end: 'failed' }
    }
    const { fresh, next } = turnPage(cursor, page.activities)
    const activities = fresh.flatMap((listed) => {
      const activity = activityFromIntervals(listed)
      return activity === undefined ? [] : [activity]
    })
    await athlete.record(activities)
    await athlete.imports.advance(
      activities.length,
      next === null ? ports.now() : null
    )
    return next === null
      ? { kind: 'end', end: 'done' }
      : { kind: 'next', cursor: next }
  })
  return step ?? { kind: 'end', end: 'stopped' }
}

/**
 * Brings in every Activity the Athlete has at Intervals.icu, newest first,
 * one page per step, so a failed page is retried on its own and the pages
 * before it are never fetched again.
 */
export const runImport = async (
  ports: ImportPorts,
  connectedAt: Date
): Promise<ImportEnd> => {
  let cursor = FIRST_PAGE
  try {
    for (let page = 1; ; page += 1) {
      for (let attempt = 1; ; attempt += 1) {
        const step = await ports.steps.do(`page ${page}, try ${attempt}`, () =>
          importPage(ports, connectedAt, cursor)
        )
        if (step.kind === 'end') return step.end
        if (step.kind === 'next') {
          cursor = step.cursor
          break
        }
        await ports.steps.sleep(
          `wait before page ${page}, try ${attempt + 1}`,
          step.ms
        )
      }
    }
  } catch (error) {
    // Out of retries: the athlete is told it stopped, rather than shown it running for ever.
    await ports.steps.do('mark failed', async () => {
      await ports.asAthlete(async (athlete) => {
        const current = await athlete.imports.find()
        if (
          isFor(connectedAt, current?.connectedAt) &&
          current?.status === 'running'
        )
          await athlete.imports.fail(ports.now())
      })
      return null
    })
    throw error
  }
}
