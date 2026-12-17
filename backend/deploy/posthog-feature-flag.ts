import { isResolved } from 'alchemy/Diff'
import * as Provider from 'alchemy/Provider'
import { Resource } from 'alchemy/Resource'
import * as Config from 'effect/Config'
import * as Data from 'effect/Data'
import * as Effect from 'effect/Effect'
import * as Redacted from 'effect/Redacted'

export interface FeatureFlagProps {
  /** The key the app reads the flag by; a new key is a new flag. */
  readonly key: string
  /** What PostHog shows beside the key, given only when the flag is made. */
  readonly name: string
}

export interface FeatureFlagAttributes {
  readonly flagId: number
  readonly key: string
}

export type FeatureFlag = Resource<
  'PostHog.FeatureFlag',
  FeatureFlagProps,
  FeatureFlagAttributes
>

/**
 * A feature flag in PostHog, made off for everyone, so the owner turns it on there.
 * Once it exists the deploy never changes it, since its rollout is the owner's;
 * one already made by hand is taken over by its key, and one removed from the list is soft-deleted.
 */
export const FeatureFlag = Resource<FeatureFlag>('PostHog.FeatureFlag')

export class PostHogFlagsFailed extends Data.TaggedError('PostHogFlagsFailed')<{
  readonly message: string
}> {}

export interface PostHogFlagSettings {
  /** https://eu.posthog.com deployed; a fake one in the tests. */
  readonly apiUrl: string
  readonly projectId: string
  /** A personal API key with `feature_flag:write` on that project. */
  readonly personalApiKey: Redacted.Redacted
}

interface StoredFlag {
  readonly id: number
  readonly key: string
  readonly deleted: boolean
}

interface FlagPage {
  readonly next: string | null
  readonly results: readonly StoredFlag[]
}

const TIMEOUT_MS = 30_000

const flagsApi = (settings: PostHogFlagSettings, fetcher: typeof fetch) => {
  const base = new URL(
    `/api/projects/${encodeURIComponent(settings.projectId)}/feature_flags/`,
    settings.apiUrl
  )

  // Answers undefined for a flag PostHog does not have.
  const call = <T>(url: URL, init: { method?: string; body?: unknown } = {}) =>
    Effect.tryPromise({
      try: async (): Promise<T | undefined> => {
        const response = await fetcher(url, {
          method: init.method ?? 'GET',
          headers: {
            Authorization: `Bearer ${Redacted.value(settings.personalApiKey)}`,
            'Content-Type': 'application/json',
          },
          body: init.body === undefined ? undefined : JSON.stringify(init.body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        if (response.status === 404) return undefined
        if (!response.ok)
          throw new Error(
            `PostHog answered ${init.method ?? 'GET'} ${url.pathname} with ${response.status}: ${await response.text()}`
          )
        return (await response.json()) as T
      },
      catch: (error) =>
        new PostHogFlagsFailed({
          message: error instanceof Error ? error.message : String(error),
        }),
    })

  const byId = Effect.fn(function* (flagId: number) {
    const flag = yield* call<StoredFlag>(new URL(`${flagId}/`, base))
    return flag?.deleted === false ? flag : undefined
  })

  const byKey = Effect.fn(function* (key: string) {
    const first = new URL(base)
    first.searchParams.set('key', key)
    let url: URL | undefined = first
    while (url !== undefined) {
      const page: FlagPage | undefined = yield* call<FlagPage>(url)
      const found = page?.results.find(
        (flag) => flag.key === key && !flag.deleted
      )
      if (found !== undefined) return found
      url = page?.next ? new URL(page.next) : undefined
    }
    return undefined
  })

  return {
    byId,
    byKey,
    create: ({ key, name }: FeatureFlagProps) =>
      call<StoredFlag>(base, {
        method: 'POST',
        body: {
          key,
          name,
          active: true,
          filters: { groups: [{ properties: [], rollout_percentage: 0 }] },
        },
      }).pipe(
        Effect.flatMap((flag) =>
          flag === undefined
            ? Effect.fail(
                new PostHogFlagsFailed({
                  message: `PostHog has no feature flags for project ${settings.projectId}.`,
                })
              )
            : Effect.succeed(flag)
        )
      ),
    softDelete: (flagId: number) =>
      call(new URL(`${flagId}/`, base), {
        method: 'PATCH',
        body: { deleted: true },
      }),
  }
}

/** The provider's lifecycle, with PostHog reached through `fetcher`, so a test can fake it. */
export const featureFlagProvider = (
  settings: PostHogFlagSettings,
  fetcher: typeof fetch = fetch
) => {
  const api = flagsApi(settings, fetcher)
  const attributesOf = (flag: StoredFlag): FeatureFlagAttributes => ({
    flagId: flag.id,
    key: flag.key,
  })

  // The flag this resource holds, else a live one with its key, which it takes over.
  const existing = Effect.fn(function* (
    key: string,
    output: FeatureFlagAttributes | undefined
  ) {
    const held =
      output?.key === key ? yield* api.byId(output.flagId) : undefined
    return held ?? (yield* api.byKey(key))
  })

  return {
    stables: ['flagId', 'key'] as ('flagId' | 'key')[],
    diff: ({
      news,
      olds,
    }: {
      readonly news: unknown
      readonly olds: FeatureFlagProps
    }) =>
      // A new key is a new flag, and the old one is soft-deleted.
      Effect.succeed(
        isResolved(news) && (news as FeatureFlagProps).key !== olds.key
          ? { action: 'replace' as const }
          : undefined
      ),
    read: Effect.fn(function* ({
      olds,
      output,
    }: {
      readonly olds: FeatureFlagProps
      readonly output: FeatureFlagAttributes | undefined
    }) {
      const flag = yield* existing(output?.key ?? olds.key, output)
      return flag === undefined ? undefined : attributesOf(flag)
    }),
    // Never sends an existing flag's filters or active, so a later deploy keeps the owner's rollout.
    reconcile: Effect.fn(function* ({
      news,
      output,
    }: {
      readonly news: FeatureFlagProps
      readonly output: FeatureFlagAttributes | undefined
    }) {
      const flag =
        (yield* existing(news.key, output)) ?? (yield* api.create(news))
      return attributesOf(flag)
    }),
    // PostHog refuses a hard delete.
    delete: Effect.fn(function* ({
      output,
    }: {
      readonly output: FeatureFlagAttributes
    }) {
      if ((yield* api.byId(output.flagId)) !== undefined)
        yield* api.softDelete(output.flagId)
    }),
  }
}

/** Registers the provider, with the project and key the jobs Worker gets too. */
export const FeatureFlagProvider = (apiUrl: string) =>
  Provider.effect(
    FeatureFlag,
    Effect.gen(function* () {
      const settings: PostHogFlagSettings = {
        apiUrl,
        projectId: yield* Config.String('POSTHOG_PROJECT_ID'),
        personalApiKey: yield* Config.Redacted('POSTHOG_PERSONAL_API_KEY'),
      }
      return featureFlagProvider(settings)
    }).pipe(Effect.orDie)
  )
