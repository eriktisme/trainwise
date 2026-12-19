import * as Provider from 'alchemy/Provider'
import { Resource } from 'alchemy/Resource'
import * as Config from 'effect/Config'
import * as Data from 'effect/Data'
import * as Effect from 'effect/Effect'
import * as Redacted from 'effect/Redacted'

import {
  CONTACT_POINT,
  FOLDER,
  type GrafanaObjectivesConfig,
  LOGS_DATASOURCE,
  METRICS_DATASOURCE,
} from './objectives'

export type GrafanaObjectivesProps = GrafanaObjectivesConfig

export interface GrafanaObjectivesAttributes {
  /** Each objective's SLO in Grafana, by the objective's ID. */
  readonly sloUuids: Readonly<Record<string, string>>
  /** The notification policy as Grafana holds it, so one changed by hand shows as drift. */
  readonly policy: unknown
  /** Whether the contact point still emails GRAFANA_ALERT_EMAIL. */
  readonly emailsOwner: boolean
}

export type GrafanaObjectives = Resource<
  'Grafana.Objectives',
  GrafanaObjectivesProps,
  GrafanaObjectivesAttributes
>

/**
 * The service level objectives in Grafana: a folder of recording and alert
 * rules, an SLO each, one dashboard, the email contact point and the whole
 * notification policy, which a deploy with drift repair puts back when it was
 * changed by hand.
 */
export const GrafanaObjectives =
  Resource<GrafanaObjectives>('Grafana.Objectives')

export class GrafanaFailed extends Data.TaggedError('GrafanaFailed')<{
  readonly message: string
}> {}

export interface GrafanaSettings {
  /** The stack's address, such as https://trainwise.grafana.net. */
  readonly url: string
  /** A service account token with the Admin role in the stack. */
  readonly token: Redacted.Redacted
  /** Where every alert goes, for now. */
  readonly alertEmail: string
}

/** Required, so a deploy without the token fails rather than leave the objectives unwatched. */
export const grafanaSettings = Effect.gen(function* () {
  const url = yield* Config.URL('GRAFANA_URL')
  return {
    url: url.href,
    token: Redacted.make(yield* Config.NonEmptyString('GRAFANA_API_TOKEN')),
    alertEmail: yield* Config.NonEmptyString('GRAFANA_ALERT_EMAIL'),
  } satisfies GrafanaSettings
})

const TIMEOUT_MS = 30_000

const SLO_API = '/api/plugins/grafana-slo-app/resources/v1/slo'

const grafanaApi =
  (settings: GrafanaSettings, fetcher: typeof fetch) =>
  // Answers undefined for what Grafana does not have.
  <T>(path: string, method = 'GET', body?: unknown) =>
    Effect.tryPromise({
      try: async (): Promise<T | undefined> => {
        const response = await fetcher(new URL(path, settings.url), {
          method,
          headers: {
            Authorization: `Bearer ${Redacted.value(settings.token)}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        if (response.status === 404) return undefined
        if (!response.ok)
          throw new Error(
            `Grafana answered ${method} ${path} with ${response.status}: ${await response.text()}`
          )
        const text = await response.text()
        return (text === '' ? {} : JSON.parse(text)) as T
      },
      catch: (error) =>
        new GrafanaFailed({
          message: error instanceof Error ? error.message : String(error),
        }),
    })

interface ContactPoint {
  readonly uid: string
  readonly name: string
  readonly settings?: { readonly addresses?: string }
}

/** The provider's lifecycle, with Grafana reached through `fetcher`, so a test can fake it. */
export const grafanaObjectivesProvider = (
  settings: GrafanaSettings,
  fetcher: typeof fetch = fetch
) => {
  const call = grafanaApi(settings, fetcher)
  const ruleGroupPath = (title: string) =>
    `/api/v1/provisioning/folder/${FOLDER.uid}/rule-groups/${encodeURIComponent(title)}`

  const contactPoint = Effect.fn(function* () {
    const found = yield* call<ContactPoint[]>(
      `/api/v1/provisioning/contact-points?name=${encodeURIComponent(CONTACT_POINT)}`
    )
    return found?.find((each) => each.name === CONTACT_POINT)
  })

  const sloExists = Effect.fn(function* (uuid: string | undefined) {
    if (uuid === undefined) return false
    return (yield* call(`${SLO_API}/${uuid}`)) !== undefined
  })

  // What a deploy compares with what it last put, to find a hand change.
  const observe = Effect.fn(function* (
    sloUuids: Readonly<Record<string, string>>
  ) {
    if ((yield* call(`/api/folders/${FOLDER.uid}`)) === undefined)
      return undefined
    const kept: Record<string, string> = {}
    for (const [id, uuid] of Object.entries(sloUuids))
      if (yield* sloExists(uuid)) kept[id] = uuid
    return {
      sloUuids: kept,
      policy: (yield* call('/api/v1/provisioning/policies')) ?? null,
      emailsOwner:
        (yield* contactPoint())?.settings?.addresses === settings.alertEmail,
    } satisfies GrafanaObjectivesAttributes
  })

  const requireDataSource = Effect.fn(function* (uid: string) {
    if ((yield* call(`/api/datasources/uid/${uid}`)) === undefined)
      yield* new GrafanaFailed({
        message: `The Grafana stack has no data source ${uid}; backend/first_deploy.md, step 8e, says which stack to use.`,
      })
  })

  const putSlo = Effect.fn(function* (
    id: string,
    slo: { readonly name: string },
    held: string | undefined
  ) {
    if (yield* sloExists(held)) {
      yield* call(`${SLO_API}/${held}`, 'PUT', { ...slo, uuid: held })
      return held as string
    }
    // One made by an earlier deploy whose state was lost is taken over by its name.
    const listed = yield* call<{ slos?: { uuid: string; name: string }[] }>(
      SLO_API
    )
    const named = listed?.slos?.find((each) => each.name === slo.name)
    if (named !== undefined) {
      yield* call(`${SLO_API}/${named.uuid}`, 'PUT', {
        ...slo,
        uuid: named.uuid,
      })
      return named.uuid
    }
    const made = yield* call<{ uuid?: string }>(SLO_API, 'POST', slo)
    if (made?.uuid === undefined)
      return yield* new GrafanaFailed({
        message: `Grafana made the SLO for ${id} but named no uuid.`,
      })
    return made.uuid
  })

  return {
    read: Effect.fn(function* ({
      output,
    }: {
      readonly output: GrafanaObjectivesAttributes | undefined
    }) {
      return yield* observe(output?.sloUuids ?? {})
    }),
    reconcile: Effect.fn(function* ({
      news,
      output,
    }: {
      readonly news: GrafanaObjectivesProps
      readonly output: GrafanaObjectivesAttributes | undefined
    }) {
      yield* requireDataSource(LOGS_DATASOURCE)
      yield* requireDataSource(METRICS_DATASOURCE)
      if ((yield* call(`/api/folders/${FOLDER.uid}`)) === undefined)
        yield* call('/api/folders', 'POST', FOLDER)

      const email = {
        name: CONTACT_POINT,
        type: 'email',
        settings: { addresses: settings.alertEmail },
      }
      const existing = yield* contactPoint()
      if (existing === undefined)
        yield* call('/api/v1/provisioning/contact-points', 'POST', email)
      else
        yield* call(
          `/api/v1/provisioning/contact-points/${existing.uid}`,
          'PUT',
          { ...email, uid: existing.uid }
        )
      // The whole tree, so an alert made by hand still reaches the owner.
      yield* call('/api/v1/provisioning/policies', 'PUT', news.policy)

      // A group put whole replaces its rules, so one removed from the list goes too.
      for (const group of news.ruleGroups)
        yield* call(ruleGroupPath(group.title), 'PUT', group)

      const sloUuids: Record<string, string> = {}
      for (const [id, slo] of Object.entries(news.slos))
        sloUuids[id] = yield* putSlo(id, slo, output?.sloUuids[id])
      for (const [id, uuid] of Object.entries(output?.sloUuids ?? {}))
        if (!(id in news.slos)) yield* call(`${SLO_API}/${uuid}`, 'DELETE')

      yield* call('/api/dashboards/db', 'POST', {
        dashboard: news.dashboard,
        folderUid: FOLDER.uid,
        overwrite: true,
      })

      const observed = yield* observe(sloUuids)
      if (observed === undefined)
        return yield* new GrafanaFailed({
          message: `Grafana lost the folder ${FOLDER.uid} while the deploy put it.`,
        })
      return observed
    }),
    delete: Effect.fn(function* ({
      olds,
      output,
    }: {
      readonly olds: GrafanaObjectivesProps
      readonly output: GrafanaObjectivesAttributes
    }) {
      for (const uuid of Object.values(output.sloUuids))
        yield* call(`${SLO_API}/${uuid}`, 'DELETE')
      yield* call(`/api/dashboards/uid/${olds.dashboard.uid}`, 'DELETE')
      for (const group of olds.ruleGroups)
        yield* call(ruleGroupPath(group.title), 'DELETE')
      // Back to Grafana's default policy first, which frees the contact point.
      yield* call('/api/v1/provisioning/policies', 'DELETE')
      const existing = yield* contactPoint()
      if (existing !== undefined)
        yield* call(
          `/api/v1/provisioning/contact-points/${existing.uid}`,
          'DELETE'
        )
      yield* call(`/api/folders/${FOLDER.uid}?forceDeleteRules=true`, 'DELETE')
    }),
  }
}

export const GrafanaObjectivesProvider = () =>
  Provider.effect(
    GrafanaObjectives,
    grafanaSettings.pipe(
      Effect.map((settings) => grafanaObjectivesProvider(settings)),
      Effect.orDie
    )
  )
