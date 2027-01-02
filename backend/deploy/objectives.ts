import { OBJECTIVE_EVENTS, type ObjectiveEvent } from '../domain/platform/log'

/** One kind of log line an objective counts. */
export interface Counted {
  readonly event: ObjectiveEvent
  /** A LogQL label filter on the line's fields: which lines count at all. */
  readonly counted?: string
  /** A LogQL label filter: which counted lines are bad, or `all` when every one is. */
  readonly bad: string
  /** The field saying how many events one line stands for, when it is not one. */
  readonly unwrap?: 'count'
}

/** A promise TrainWise makes to athletes, counted from the Workers' log lines. */
export interface Objective {
  /** Names its metrics, rules and SLO, so it never changes. */
  readonly id: string
  readonly name: string
  /** What breaks when it does, for the alert. */
  readonly broken: string
  /** What athletes notice, for the alert. */
  readonly noticed: string
  /** Where to look first, for the alert. */
  readonly lookFirst: string
  /** The share of events that must be good over 28 days. */
  readonly target: number
  readonly lines: readonly Counted[]
}

/*
 * Provisional: the four weeks of shadow set each target just under what they
 * showed, in the change that also turns ALERTS_ON on.
 */
const SHADOW_TARGET = 0.99

/** Off for the four weeks of shadow: the alert rules exist, paused. */
export const ALERTS_ON = false

const REAL_ATHLETE = 'synthetic!="true"'

export const OBJECTIVES: readonly Objective[] = [
  {
    id: 'app_in_step',
    name: 'The app stays in step',
    broken:
      "The API answers the app's Updates or Commands with a server error.",
    noticed:
      'The app stops showing new training, or holds changes unsent, until it is answered.',
    lookFirst:
      'Sentry for the API, then Loki: `request answered` with a `status` of 500 or above, by `route`.',
    target: SHADOW_TARGET,
    lines: [
      {
        event: OBJECTIVE_EVENTS.requestAnswered,
        // A 401 or 429 is a refusal with a reason, not a fault.
        counted: `route=~"/v1/updates|/v1/commands" and status!="401" and status!="429" and ${REAL_ATHLETE}`,
        bad: 'status >= 500',
      },
    ],
  },
  {
    id: 'change_taken',
    name: 'A change is taken',
    broken: 'Commands fail rather than being applied or refused with a reason.',
    noticed:
      'A change made in the app does not stick, and the app keeps sending it again.',
    lookFirst:
      'Sentry, under `command <name>`, then Loki: `command answered` with `outcome` `failed`, by `command` and `reason`.',
    target: SHADOW_TARGET,
    lines: [
      {
        event: OBJECTIVE_EVENTS.commandAnswered,
        counted: REAL_ATHLETE,
        bad: 'outcome="failed"',
      },
    ],
  },
  {
    id: 'activities_arrive',
    name: 'Activities arrive soon',
    broken:
      "Activities are stored more than 15 minutes after Intervals.icu's webhook, or not at all.",
    noticed:
      'A finished session is missing from TrainWise, so Readiness and the plan do not count it.',
    lookFirst:
      'Loki: `activity synced` by `outcome` and `delayMs`, and `activities missed by webhooks`; then the queues and Intervals.icu.',
    target: SHADOW_TARGET,
    lines: [
      {
        event: OBJECTIVE_EVENTS.activitySynced,
        // A Connection the Athlete removed or revoked is theirs to fix; a line from before happenedAt has no delay to judge.
        counted: 'outcome!~"not connected|refused|forbidden" and delayMs!=""',
        bad: 'outcome!="synced" or delayMs > 900000',
      },
      {
        event: OBJECTIVE_EVENTS.activitiesMissedByWebhooks,
        bad: 'all',
        unwrap: 'count',
      },
    ],
  },
  {
    id: 'workout_on_watch',
    name: 'The Workout is on the watch in time',
    broken:
      "Workouts fail to reach the Intervals.icu calendar, or reach it after the Athlete's day began.",
    noticed:
      "The watch has no Workout, or yesterday's, when the athlete starts training.",
    lookFirst:
      'Loki: `workout delivery ended` by `outcome`, `reason` and `inTime`; then the nightly run and Intervals.icu.',
    target: SHADOW_TARGET,
    lines: [
      {
        // Each line is one attempt, so a failed Delivery a later run sends counts once bad and once good: the failure still risked an empty watch.
        event: OBJECTIVE_EVENTS.workoutDeliveryEnded,
        // The Athlete's to fix: they granted no calendar access, or disconnected.
        counted: 'reason!~"no calendar access|not connected"',
        bad: 'outcome!="sent" or inTime!="true"',
      },
    ],
  },
  {
    id: 'coach_answers',
    name: 'The Coach answers',
    broken: 'Coach turns end failed or declined instead of in an answer.',
    noticed: 'The Coach says something went wrong, or says nothing.',
    lookFirst:
      'Sentry, under the Coach, then the AI Gateway and Loki: `coach answered` by `outcome`.',
    target: SHADOW_TARGET,
    lines: [
      {
        event: OBJECTIVE_EVENTS.coachAnswered,
        // A turn the Spend Cap stopped is the cap working, and one the Athlete stopped is their choice.
        counted: `outcome!~"over cap|stopped" and ${REAL_ATHLETE}`,
        bad: 'outcome!="answered"',
      },
    ],
  },
]

/*
 * Every exported line; Cloudflare's OTLP export puts the Worker's console.log
 * text in the body, which `| json` reads, so no label is needed but one Loki
 * requires to be non-empty.
 */
export const DEPLOYED_LINES = '{service_name=~".+"}'

/** The lines a count reads: those over `range`, such as `1h`, ending `offset` before now, such as `2m`. */
export interface TimeWindow {
  readonly range: string
  readonly offset?: string
}

// LogQL puts the offset after the range's brackets: `[1m] offset 2m`.
const rangeOf = ({ range, offset }: TimeWindow): string =>
  offset === undefined ? `[${range}]` : `[${range}] offset ${offset}`

const pipeline = (stream: string, line: Counted, bad: boolean): string =>
  [
    `${stream} |= \`${line.event}\` | json | event=\`${line.event}\``,
    ...(line.counted === undefined ? [] : [line.counted]),
    ...(bad && line.bad !== 'all' ? [line.bad] : []),
    '__error__=``',
    ...(line.unwrap === undefined ? [] : [`unwrap ${line.unwrap}`]),
  ].join(' | ')

const over = (
  stream: string,
  line: Counted,
  bad: boolean,
  window: TimeWindow
): string =>
  `${line.unwrap === undefined ? 'count_over_time' : 'sum_over_time'}(${pipeline(stream, line, bad)} ${rangeOf(window)})`

const alsoCounting = (line: Counted, filter: string): Counted => ({
  ...line,
  counted:
    line.counted === undefined ? filter : `${line.counted} and ${filter}`,
})

// `or vector(0)` answers 0 rather than nothing when no line matched.
const orZero = (query: string): string => `(${query} or vector(0))`

const sumOf = (parts: readonly string[]): string =>
  parts.map((part) => orZero(`sum(${part})`)).join(' + ')

/** LogQL for an objective's counts over a window, read from the lines `stream` selects. */
export const queriesOf = (objective: Objective, stream: string) => {
  const events = (window: TimeWindow) =>
    sumOf(objective.lines.map((line) => over(stream, line, false, window)))
  const bad = (window: TimeWindow) =>
    sumOf(objective.lines.map((line) => over(stream, line, true, window)))
  return {
    events,
    bad,
    good: (window: TimeWindow) => `(${events(window)}) - (${bad(window)})`,
    /*
     * How many Athletes the bad events came from. A bad line with no Athlete,
     * such as a request that failed before it signed one in, counts as one of
     * its own, so an outage that fails everyone before sign-in still counts.
     */
    athletesWithBad: (window: TimeWindow) =>
      [
        orZero(
          `count(${objective.lines
            .map(
              (line) =>
                `sum by (athleteId) (${over(stream, alsoCounting(line, 'athleteId!=""'), true, window)})`
            )
            .join(' or ')})`
        ),
        sumOf(
          objective.lines.map((line) =>
            over(stream, alsoCounting(line, 'athleteId=""'), true, window)
          )
        ),
      ].join(' + '),
  }
}

/** The Mimir metrics the recording rules write, one value a minute. */
export const metricsOf = (objective: Objective) => ({
  good: `trainwise_slo_${objective.id}_good`,
  events: `trainwise_slo_${objective.id}_events`,
})

/** The stack's own data sources, which Grafana Cloud makes with these UIDs. */
export const LOGS_DATASOURCE = 'grafanacloud-logs'
export const METRICS_DATASOURCE = 'grafanacloud-prom'

export const FOLDER = {
  uid: 'trainwise-objectives',
  title: 'TrainWise objectives',
}
export const CONTACT_POINT = 'TrainWise owner'

// Few events: 63 Intervals.icu webhooks in the week to 15 December 2026, so one failure is 1.6% of a week, and an alert also needs this many bad events from this many Athletes.
const MIN_BAD_EVENTS = 3
const MIN_ATHLETES = 2

/*
 * A 28-day budget spent 14 times too fast is gone in two days; 3 times, in
 * nine. Windows are hours and days, not minutes, since a quiet hour holds no
 * events at all.
 */
const BURNS = [
  {
    speed: 'fast',
    severity: 'P1',
    burn: 14,
    range: '6h',
    seconds: 6 * 3600,
    interval: 300,
    gone: 'about two days',
  },
  {
    speed: 'slow',
    severity: 'P2',
    burn: 3,
    range: '3d',
    seconds: 3 * 86_400,
    interval: 1800,
    gone: 'about nine days',
  },
] as const

const lokiQuery = (refId: string, expr: string, seconds: number) => ({
  refId,
  queryType: 'instant',
  datasourceUid: LOGS_DATASOURCE,
  relativeTimeRange: { from: seconds, to: 0 },
  model: { refId, expr, queryType: 'instant' },
})

export interface AlertRuleGroup {
  readonly title: string
  /** Seconds between evaluations. */
  readonly interval: number
  readonly rules: readonly Record<string, unknown>[]
}

const ruleOf = (group: string, uid: string, title: string) => ({
  uid,
  title,
  folderUID: FOLDER.uid,
  ruleGroup: group,
})

// Counts the minute that ended two minutes ago, so a line Cloudflare exports late is still counted, once.
const RECORDED_MINUTE: TimeWindow = { range: '1m', offset: '2m' }

const recordingRules = (stream: string): AlertRuleGroup => ({
  title: 'objective-counts',
  interval: 60,
  rules: OBJECTIVES.flatMap((objective) => {
    const queries = queriesOf(objective, stream)
    const metrics = metricsOf(objective)
    return (['good', 'events'] as const).map((kind) => ({
      ...ruleOf(
        'objective-counts',
        `${objective.id}-${kind}`,
        `${objective.name}: ${kind} events`
      ),
      record: {
        metric: metrics[kind],
        from: 'A',
        target_datasource_uid: METRICS_DATASOURCE,
      },
      data: [lokiQuery('A', queries[kind](RECORDED_MINUTE), 240)],
      for: '0s',
      labels: { objective: objective.id },
    }))
  }),
})

const alertRules = (
  stream: string,
  burn: (typeof BURNS)[number]
): AlertRuleGroup => {
  const group = `objectives-${burn.speed}-burn`
  const window: TimeWindow = { range: burn.range }
  return {
    title: group,
    interval: burn.interval,
    rules: OBJECTIVES.map((objective) => {
      const queries = queriesOf(objective, stream)
      const badShare = Number((burn.burn * (1 - objective.target)).toFixed(6))
      return {
        ...ruleOf(
          group,
          `${objective.id}-${burn.speed}`,
          `${objective.name}: ${burn.speed} burn`
        ),
        condition: 'D',
        data: [
          lokiQuery('A', queries.bad(window), burn.seconds),
          lokiQuery('B', queries.events(window), burn.seconds),
          lokiQuery('C', queries.athletesWithBad(window), burn.seconds),
          {
            refId: 'D',
            datasourceUid: '__expr__',
            relativeTimeRange: { from: 0, to: 0 },
            model: {
              refId: 'D',
              type: 'math',
              expression: `$B > 0 && $A / $B >= ${badShare} && $A >= ${MIN_BAD_EVENTS} && $C >= ${MIN_ATHLETES}`,
            },
          },
        ],
        // No events is no news; Better Stack's probes and heartbeats cover the quiet.
        noDataState: 'OK',
        execErrState: 'Error',
        for: '0s',
        isPaused: !ALERTS_ON,
        labels: { severity: burn.severity, objective: objective.id },
        annotations: {
          summary: objective.broken,
          description: `${objective.noticed} At this pace the 28 days' error budget is gone in ${burn.gone}.`,
          look_first: objective.lookFirst,
        },
      }
    }),
  }
}

const sloOf = (objective: Objective) => {
  const metrics = metricsOf(objective)
  return {
    name: objective.name,
    description: objective.broken,
    query: {
      type: 'freeform',
      freeform: {
        query: `sum(sum_over_time(${metrics.good}[$__rate_interval])) / sum(sum_over_time(${metrics.events}[$__rate_interval]))`,
      },
    },
    objectives: [{ value: objective.target, window: '28d' }],
    destinationDatasource: { uid: METRICS_DATASOURCE },
    folder: { uid: FOLDER.uid },
    labels: [{ key: 'objective', value: objective.id }],
    // Without `alerting` the SLO makes no alert rules of its own; ours above carry the minimum.
  }
}

const metricsPanel = (
  type: string,
  title: string,
  gridPos: Record<string, number>,
  targets: readonly { expr: string; legendFormat?: string }[],
  extra: Record<string, unknown> = {}
) => ({
  type,
  title,
  gridPos,
  datasource: { type: 'prometheus', uid: METRICS_DATASOURCE },
  targets: targets.map((target, at) => ({
    refId: String.fromCharCode(65 + at),
    ...target,
  })),
  ...extra,
})

const dashboard = () => ({
  uid: 'trainwise-objectives',
  title: 'TrainWise objectives',
  tags: ['trainwise', 'slo'],
  time: { from: 'now-28d', to: 'now' },
  schemaVersion: 39,
  panels: OBJECTIVES.flatMap((objective, row) => {
    const { good, events } = metricsOf(objective)
    const y = row * 8
    return [
      metricsPanel(
        'stat',
        `${objective.name}, 28 days`,
        { x: 0, y, w: 6, h: 8 },
        [
          {
            expr: `sum(sum_over_time(${good}[28d])) / sum(sum_over_time(${events}[28d]))`,
          },
        ],
        {
          options: { reduceOptions: { calcs: ['lastNotNull'] } },
          fieldConfig: {
            defaults: { unit: 'percentunit', decimals: 2 },
            overrides: [],
          },
        }
      ),
      metricsPanel(
        'timeseries',
        `${objective.name}, good and bad each hour`,
        { x: 6, y, w: 18, h: 8 },
        [
          {
            expr: `sum(sum_over_time(${good}[1h]))`,
            legendFormat: 'good',
          },
          {
            expr: `sum(sum_over_time(${events}[1h])) - sum(sum_over_time(${good}[1h]))`,
            legendFormat: 'bad',
          },
        ],
        { interval: '1h' }
      ),
    ]
  }),
})

/** Everything the deploy puts in Grafana for the objectives, reading the lines `stream` selects. */
export const grafanaObjectives = (stream: string = DEPLOYED_LINES) => ({
  ruleGroups: [
    recordingRules(stream),
    ...BURNS.map((burn) => alertRules(stream, burn)),
  ],
  slos: Object.fromEntries(
    OBJECTIVES.map((objective) => [objective.id, sloOf(objective)])
  ),
  dashboard: dashboard(),
  policy: {
    receiver: CONTACT_POINT,
    // Every alert keeps its severity, so paging P1 can be a child route later without touching the rules.
    group_by: ['alertname', 'objective', 'severity'],
    group_wait: '30s',
    group_interval: '5m',
    repeat_interval: '4h',
  },
})

export type GrafanaObjectivesConfig = ReturnType<typeof grafanaObjectives>
