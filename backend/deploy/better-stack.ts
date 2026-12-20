import * as Provider from 'alchemy/Provider'
import { Resource } from 'alchemy/Resource'
import * as Config from 'effect/Config'
import * as Data from 'effect/Data'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Redacted from 'effect/Redacted'

/*
 * Better Stack's Uptime API, as https://betterstack.com/docs/uptime/api/ documents it.
 * Each kind of object has its own API version there.
 */
const MONITORS = '/api/v6/monitors'
const HEARTBEATS = '/api/v5/heartbeats'
const STATUS_PAGES = '/api/v8/status-pages'
const resourcesOf = (statusPageId: string) =>
  `/api/v6/status-pages/${statusPageId}/resources`

// Only email, the free plan's alert; the owner is the only one it reaches.
const EMAIL_ONLY = { email: true, sms: false, call: false, push: false }

export class BetterStackFailed extends Data.TaggedError('BetterStackFailed')<{
  readonly message: string
}> {}

export interface BetterStackSettings {
  /** https://incidents.betterstack.com deployed; a fake one in the tests. */
  readonly apiUrl: string
  /** A team-based API token with Incidents selected, of the team that holds TrainWise's monitors. */
  readonly token: Redacted.Redacted
}

/** Only prod is watched from outside, so only its deploy fails without the token; another stage needs none. */
export const requireBetterStackToken = (stage: string) =>
  stage === 'prod'
    ? Config.NonEmptyString('BETTER_STACK_API_TOKEN').pipe(Effect.asVoid)
    : Effect.void

// Empty outside prod, which never calls Better Stack, as requireBetterStackToken holds it to.
const betterStackSettings = Config.String('BETTER_STACK_API_TOKEN').pipe(
  Config.withDefault(''),
  Effect.map((token): BetterStackSettings => ({
    apiUrl: 'https://incidents.betterstack.com',
    token: Redacted.make(token),
  }))
)

interface Item<A> {
  readonly id: string
  readonly attributes: A
}

interface Page<A> {
  readonly data: readonly Item<A>[]
  readonly pagination?: { readonly next: string | null }
}

const TIMEOUT_MS = 30_000

const betterStackApi = (
  settings: BetterStackSettings,
  fetcher: typeof fetch
) => {
  // Answers undefined for what Better Stack does not have, and for a delete.
  const call = <T>(path: string, method = 'GET', body?: unknown) =>
    Effect.tryPromise({
      try: async (): Promise<T | undefined> => {
        const url = new URL(path, settings.apiUrl)
        const response = await fetcher(url, {
          method,
          headers: {
            Authorization: `Bearer ${Redacted.value(settings.token)}`,
            'Content-Type': 'application/json',
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        if (response.status === 404) return undefined
        if (!response.ok)
          throw new Error(
            `Better Stack answered ${method} ${url.pathname} with ${response.status}: ${await response.text()}`
          )
        const text = await response.text()
        return text === '' ? undefined : (JSON.parse(text) as T)
      },
      catch: (error) =>
        new BetterStackFailed({
          message: error instanceof Error ? error.message : String(error),
        }),
    })

  const one = <A>(path: string, method = 'GET', body?: unknown) =>
    call<{ data: Item<A> }>(path, method, body).pipe(
      Effect.map((answer) => answer?.data)
    )

  // Every page of a list, by following its next link.
  const all = <A>(path: string) =>
    Effect.gen(function* () {
      const items: Item<A>[] = []
      let next: string | null | undefined = path
      while (next) {
        const page: Page<A> | undefined = yield* call<Page<A>>(next)
        items.push(...(page?.data ?? []))
        next = page?.pagination?.next
      }
      return items
    })

  // One the deploy made, else one with the same name, which it takes over.
  const held = <A>(
    collection: string,
    id: string | undefined,
    query: string,
    isIt: (attributes: A) => boolean
  ) =>
    Effect.gen(function* () {
      const kept =
        id === undefined ? undefined : yield* one<A>(`${collection}/${id}`)
      if (kept !== undefined) return kept
      return (yield* all<A>(`${collection}?${query}`)).find((item) =>
        isIt(item.attributes)
      )
    })

  // Made, or changed to match, so a hand change is put back.
  const put = <A>(
    collection: string,
    existing: Item<A> | undefined,
    body: object
  ) =>
    Effect.gen(function* () {
      const item =
        existing === undefined
          ? yield* one<A>(collection, 'POST', body)
          : yield* one<A>(`${collection}/${existing.id}`, 'PATCH', body)
      if (item === undefined)
        return yield* new BetterStackFailed({
          message: `Better Stack answered nothing for ${collection}.`,
        })
      return item
    })

  return { call, one, all, held, put }
}

export interface MonitorProps {
  /** The name Better Stack's emails and the status page's editor show. */
  readonly name: string
  readonly url: string
  /** Seconds between checks. */
  readonly checkFrequency: number
}

export interface MonitorAttributes extends MonitorProps {
  readonly monitorId: string
  readonly email: boolean
}

export type Monitor = Resource<
  'BetterStack.Monitor',
  MonitorProps,
  MonitorAttributes
>

/** A check from outside that a page answers, emailing the owner when it stops. */
export const Monitor = Resource<Monitor>('BetterStack.Monitor')

interface StoredMonitor {
  readonly pronounceable_name: string
  readonly url: string
  readonly check_frequency: number
  readonly email: boolean
}

export const monitorProvider = (
  settings: BetterStackSettings,
  fetcher: typeof fetch = fetch
) => {
  const api = betterStackApi(settings, fetcher)
  const attributesOf = ({
    id,
    attributes,
  }: Item<StoredMonitor>): MonitorAttributes => ({
    monitorId: id,
    name: attributes.pronounceable_name,
    url: attributes.url,
    checkFrequency: attributes.check_frequency,
    email: attributes.email,
  })
  const existing = (name: string, output: MonitorAttributes | undefined) =>
    api.held<StoredMonitor>(
      MONITORS,
      output?.monitorId,
      `pronounceable_name=${encodeURIComponent(name)}`,
      (monitor) => monitor.pronounceable_name === name
    )

  return {
    stables: ['monitorId'] as 'monitorId'[],
    read: Effect.fn(function* ({
      olds,
      output,
    }: {
      readonly olds: MonitorProps
      readonly output: MonitorAttributes | undefined
    }) {
      const monitor = yield* existing(output?.name ?? olds.name, output)
      return monitor === undefined ? undefined : attributesOf(monitor)
    }),
    reconcile: Effect.fn(function* ({
      news,
      output,
    }: {
      readonly news: MonitorProps
      readonly output: MonitorAttributes | undefined
    }) {
      const monitor = yield* api.put(
        MONITORS,
        yield* existing(news.name, output),
        {
          pronounceable_name: news.name,
          url: news.url,
          monitor_type: 'status',
          check_frequency: news.checkFrequency,
          ...EMAIL_ONLY,
        }
      )
      return attributesOf(monitor)
    }),
    delete: ({ output }: { readonly output: MonitorAttributes }) =>
      api.call(`${MONITORS}/${output.monitorId}`, 'DELETE'),
  }
}

export interface HeartbeatProps {
  readonly name: string
  /** Seconds between the runs that ping it. */
  readonly period: number
  /** Seconds past the period a run may take before Better Stack emails the owner. */
  readonly grace: number
}

export interface HeartbeatAttributes extends HeartbeatProps {
  readonly heartbeatId: string
  readonly email: boolean
  /** The address a run pings, a secret, since anyone holding it could keep the heartbeat green. */
  readonly url: Redacted.Redacted
}

export type Heartbeat = Resource<
  'BetterStack.Heartbeat',
  HeartbeatProps,
  HeartbeatAttributes
>

/** Listens for a scheduled run, and emails the owner when one does not report it completed in time. */
export const Heartbeat = Resource<Heartbeat>('BetterStack.Heartbeat')

interface StoredHeartbeat extends HeartbeatProps {
  readonly email: boolean
  readonly url: string
}

export const heartbeatProvider = (
  settings: BetterStackSettings,
  fetcher: typeof fetch = fetch
) => {
  const api = betterStackApi(settings, fetcher)
  const attributesOf = ({
    id,
    attributes,
  }: Item<StoredHeartbeat>): HeartbeatAttributes => ({
    heartbeatId: id,
    name: attributes.name,
    period: attributes.period,
    grace: attributes.grace,
    email: attributes.email,
    url: Redacted.make(attributes.url),
  })
  // Better Stack finds a heartbeat by part of its name, so the whole name is matched here.
  const existing = (name: string, output: HeartbeatAttributes | undefined) =>
    api.held<StoredHeartbeat>(
      HEARTBEATS,
      output?.heartbeatId,
      `name=${encodeURIComponent(name)}`,
      (heartbeat) => heartbeat.name === name
    )

  return {
    stables: ['heartbeatId', 'url'] as ('heartbeatId' | 'url')[],
    read: Effect.fn(function* ({
      olds,
      output,
    }: {
      readonly olds: HeartbeatProps
      readonly output: HeartbeatAttributes | undefined
    }) {
      const heartbeat = yield* existing(output?.name ?? olds.name, output)
      return heartbeat === undefined ? undefined : attributesOf(heartbeat)
    }),
    reconcile: Effect.fn(function* ({
      news,
      output,
    }: {
      readonly news: HeartbeatProps
      readonly output: HeartbeatAttributes | undefined
    }) {
      const heartbeat = yield* api.put(
        HEARTBEATS,
        yield* existing(news.name, output),
        {
          name: news.name,
          period: news.period,
          grace: news.grace,
          ...EMAIL_ONLY,
        }
      )
      return attributesOf(heartbeat)
    }),
    delete: ({ output }: { readonly output: HeartbeatAttributes }) =>
      api.call(`${HEARTBEATS}/${output.heartbeatId}`, 'DELETE'),
  }
}

/** One line of the status page, green or red from the monitor or heartbeat it shows. */
export interface StatusPagePart {
  /** What a visitor reads. */
  readonly name: string
  readonly type: 'Monitor' | 'Heartbeat'
  readonly id: string
}

export interface StatusPageProps {
  readonly companyName: string
  readonly companyUrl: string
  /** Its address at Better Stack, unique across every account there. */
  readonly subdomain: string
  /** Its own address, a CNAME to Better Stack. */
  readonly customDomain: string
  readonly timezone: string
  /** In the order the page shows them. */
  readonly parts: readonly StatusPagePart[]
}

export interface StatusPageAttributes extends Omit<StatusPageProps, 'parts'> {
  readonly statusPageId: string
  readonly parts: readonly StatusPagePart[]
}

export type StatusPage = Resource<
  'BetterStack.StatusPage',
  StatusPageProps,
  StatusPageAttributes
>

/** The public page that says whether each part of TrainWise works, set only from its monitors and heartbeats. */
export const StatusPage = Resource<StatusPage>('BetterStack.StatusPage')

interface StoredStatusPage {
  readonly company_name: string
  readonly company_url: string | null
  readonly subdomain: string
  readonly custom_domain: string | null
  readonly timezone: string
}

interface StoredPart {
  readonly public_name: string
  readonly resource_type: string
  readonly resource_id: string | null
  readonly position: number
}

export const statusPageProvider = (
  settings: BetterStackSettings,
  fetcher: typeof fetch = fetch
) => {
  const api = betterStackApi(settings, fetcher)
  const existing = (
    subdomain: string,
    output: StatusPageAttributes | undefined
  ) =>
    api.held<StoredStatusPage>(
      STATUS_PAGES,
      output?.statusPageId,
      '',
      (page) => page.subdomain === subdomain
    )
  const partsOf = (statusPageId: string) =>
    api.all<StoredPart>(resourcesOf(statusPageId))

  const observe = Effect.fn(function* ({
    id,
    attributes,
  }: Item<StoredStatusPage>) {
    const parts = [...(yield* partsOf(id))].sort(
      (a, b) => a.attributes.position - b.attributes.position
    )
    return {
      statusPageId: id,
      companyName: attributes.company_name,
      companyUrl: attributes.company_url ?? '',
      subdomain: attributes.subdomain,
      customDomain: attributes.custom_domain ?? '',
      timezone: attributes.timezone,
      parts: parts.map(({ attributes: part }) => ({
        name: part.public_name,
        type: part.resource_type as StatusPagePart['type'],
        id: part.resource_id ?? '',
      })),
    } satisfies StatusPageAttributes
  })

  return {
    stables: ['statusPageId'] as 'statusPageId'[],
    read: Effect.fn(function* ({
      olds,
      output,
    }: {
      readonly olds: StatusPageProps
      readonly output: StatusPageAttributes | undefined
    }) {
      const page = yield* existing(output?.subdomain ?? olds.subdomain, output)
      return page === undefined ? undefined : yield* observe(page)
    }),
    reconcile: Effect.fn(function* ({
      news,
      output,
    }: {
      readonly news: StatusPageProps
      readonly output: StatusPageAttributes | undefined
    }) {
      const page = yield* api.put(
        STATUS_PAGES,
        yield* existing(news.subdomain, output),
        {
          company_name: news.companyName,
          company_url: news.companyUrl,
          subdomain: news.subdomain,
          custom_domain: news.customDomain,
          timezone: news.timezone,
        }
      )
      const path = resourcesOf(page.id)
      const shown = yield* partsOf(page.id)
      for (const [position, part] of news.parts.entries()) {
        const found = shown.find(
          ({ attributes }) =>
            attributes.resource_type === part.type &&
            attributes.resource_id === part.id
        )
        const body = {
          resource_type: part.type,
          resource_id: part.id,
          public_name: part.name,
          position,
          widget_type: 'history',
        }
        if (found === undefined) yield* api.call(path, 'POST', body)
        else if (
          found.attributes.public_name !== part.name ||
          found.attributes.position !== position
        )
          yield* api.call(`${path}/${found.id}`, 'PATCH', body)
      }
      // A part added by hand goes, so the page shows only what the deploy chose.
      for (const { id, attributes } of shown)
        if (
          !news.parts.some(
            (part) =>
              part.type === attributes.resource_type &&
              part.id === attributes.resource_id
          )
        )
          yield* api.call(`${path}/${id}`, 'DELETE')
      return yield* observe(page)
    }),
    delete: ({ output }: { readonly output: StatusPageAttributes }) =>
      api.call(`${STATUS_PAGES}/${output.statusPageId}`, 'DELETE'),
  }
}

const registered = <P>(make: (settings: BetterStackSettings) => P) =>
  betterStackSettings.pipe(Effect.map(make), Effect.orDie)

/** Registers the three providers, with the one token they share. */
export const BetterStackProviders = () =>
  Layer.mergeAll(
    Provider.effect(
      Monitor,
      registered((settings) => monitorProvider(settings))
    ),
    Provider.effect(
      Heartbeat,
      registered((settings) => heartbeatProvider(settings))
    ),
    Provider.effect(
      StatusPage,
      registered((settings) => statusPageProvider(settings))
    )
  )
