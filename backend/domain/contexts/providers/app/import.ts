import type { ProviderActivity } from '@/domain/contexts/training'

import type { StoredConnection } from '../domain/connection'
import {
  activityFromIntervals,
  FIRST_PAGE,
  type Import,
  type IntervalsActivity,
  type PageCursor,
  PAGE_SIZE,
  turnPage,
  UnreadablePage,
} from '../domain/import'
import type { IntervalsAnswer } from './ask-intervals'
import type { Secrets } from './ports'

/** A Workflow's steps: each `do` runs until it succeeds, retried on its own, and is never run again once done. */
export interface Steps {
  readonly do: <T>(name: string, work: () => Promise<T>) => Promise<T>
  /** The Workflow's own timer, not a held request, so a waiting Import costs nothing. */
  readonly sleep: (name: string, ms: number) => Promise<void>
}

/** Every request to Intervals.icu, from every Import at once, asks here first. */
export interface RequestBudget {
  /**
   * Reserves the next request: the time, now or later, it may be sent at,
   * kept for this taker alone. Given `longestWaitMs`, a later time is
   * answered but not reserved.
   */
  readonly reserve: (longestWaitMs?: number) => Promise<number>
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
    /** The earliest local date to list, or the start of time. */
    readonly oldest?: string
    readonly newest: string | null
    readonly limit: number
  }) => Promise<ActivitiesPage>
  /** One Activity, or null once Intervals.icu no longer has it, such as after the Athlete deleted it. */
  readonly activity: (request: {
    readonly accessToken: string
    readonly activityId: string
  }) => Promise<IntervalsAnswer<IntervalsActivity | null>>
}

/** The Import of the one Athlete the repository was made for. */
export interface AthletesImports {
  readonly find: () => Promise<Import | undefined>
  /** Starts the Import for a new Connection, in place of any earlier one. */
  readonly start: (connectedAt: Date) => Promise<void>
  /** Counts a page in, only once: a page retried after it was counted changes nothing. */
  readonly advance: (progress: {
    readonly page: number
    readonly by: number
    readonly finishedAt: Date | null
  }) => Promise<void>
  readonly fail: (at: Date) => Promise<void>
}

/** What one page needs, all in one transaction as the Athlete. */
export interface AthletesImportPorts {
  readonly athleteId: string
  /** The Athlete's Connection, held so that nobody can disconnect or replace it until the transaction ends. */
  readonly holdConnection: () => Promise<StoredConnection | undefined>
  /** Marks the held Connection lost, after Intervals.icu refused its token. */
  readonly markLost: (connectedAt: Date, at: Date) => Promise<void>
  readonly imports: AthletesImports
  /** Stores a page as sent by this account, the held Connection's. */
  readonly record: (
    account: string,
    activities: readonly ProviderActivity[]
  ) => Promise<number>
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
  | { readonly kind: 'rate limited' }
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

/** A page that came back 429 this often has not been fetched in a sensible time, so the Import says it failed. */
export const TRIES_PER_PAGE = 10

/** The Import gave up on a page Intervals.icu kept answering 429. */
export class TooManyTries extends Error {
  constructor(page: number) {
    super(`Page ${page} was rate limited ${TRIES_PER_PAGE} times.`)
    this.name = 'TooManyTries'
  }
}

/*
 * One transaction per page, holding the Connection through the request, so a
 * disconnect waits for at most one page and no request starts after it. It
 * stays open for that one request, 10 seconds at most.
 */
const importPage = async (
  ports: ImportPorts,
  connectedAt: Date,
  page: number,
  cursor: PageCursor
): Promise<PageStep> => {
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
    // Lost by another job, so its token is never sent again.
    if (connection.lostAt !== null) {
      await athlete.imports.fail(ports.now())
      return { kind: 'end', end: 'failed' }
    }
    const accessToken = await ports.secrets
      .openToken(connection.sealedAccessToken, athlete.athleteId)
      .catch(() => undefined)
    if (accessToken === undefined) {
      await athlete.imports.fail(ports.now())
      return { kind: 'end', end: 'failed' }
    }
    const listed = await ports.intervals.listActivities({
      accessToken,
      providerAthleteId: connection.providerAthleteId,
      newest: cursor.newest,
      limit: PAGE_SIZE,
    })
    if (listed.outcome === 'unavailable') throw new IntervalsUnavailable()
    if (listed.outcome === 'rate limited') {
      await ports.budget.pauseUntil(ports.now().getTime() + listed.retryAfterMs)
      return { kind: 'rate limited' }
    }
    if (listed.outcome === 'refused') {
      await athlete.markLost(connection.connectedAt, ports.now())
      await athlete.imports.fail(ports.now())
      return { kind: 'end', end: 'failed' }
    }
    let turned: ReturnType<typeof turnPage>
    try {
      turned = turnPage(cursor, listed.activities)
    } catch (error) {
      if (!(error instanceof UnreadablePage)) throw error
      // The same page would come back the same, so asking again cannot help.
      await athlete.imports.fail(ports.now())
      return { kind: 'end', end: 'failed' }
    }
    const { fresh, next } = turned
    const activities = fresh.flatMap((each) => {
      const activity = activityFromIntervals(each)
      return activity === undefined ? [] : [activity]
    })
    await athlete.record(connection.providerAthleteId, activities)
    // A page that runs again after it was counted, such as after a crash, is stored again but not counted again.
    if (current.pages < page)
      await athlete.imports.advance({
        page,
        by: activities.length,
        finishedAt: next === null ? ports.now() : null,
      })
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
        if (attempt > TRIES_PER_PAGE) throw new TooManyTries(page)
        const tried = `page ${page}, try ${attempt}`
        // Reserved once and slept for once, so a busy budget never sends the Import back to ask again.
        const at = await ports.steps.do(`reserve ${tried}`, () =>
          ports.budget.reserve()
        )
        const waitMs = at - ports.now().getTime()
        if (waitMs > 0) await ports.steps.sleep(`wait for ${tried}`, waitMs)
        const step = await ports.steps.do(tried, () =>
          importPage(ports, connectedAt, page, cursor)
        )
        if (step.kind === 'end') return step.end
        if (step.kind === 'next') {
          cursor = step.cursor
          break
        }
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
