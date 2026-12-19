import type { ReactNode } from 'react'

// Durations as the app writes them, "3 h 40", kept on one line.
const H = '\u00a0h\u00a0'

const TARGET = 240
const STRETCH = 215
const RANGE = { low: 211, likely: 220, high: 229 }

const SCALE_FROM = 190
const SCALE_TO = 250
const at = (minutes: number): string =>
  `${(((minutes - SCALE_FROM) / (SCALE_TO - SCALE_FROM)) * 100).toFixed(1)}%`

const MARKS = [
  { minutes: STRETCH, label: `Stretch 3${H}35` },
  { minutes: TARGET, label: `Target 4${H}00` },
] as const

const REASONS = [
  ['What would help most', `Build your longest run towards 2${H}15`],
  [
    'Holding it back',
    `Your longest run in the last 6 weeks was 1${H}50; the distance needs about 2${H}15`,
  ],
  ['What it rests on', 'Your threshold pace, set 12 days ago'],
] as const

const Caption = ({ children }: { readonly children: ReactNode }) => (
  <figcaption className="text-sm text-muted">{children}</figcaption>
)

const Terms = ({
  rows,
}: {
  readonly rows: readonly (readonly [string, readonly string[]])[]
}) => (
  <dl className="m-0 flex flex-col text-md leading-[1.5]">
    {rows.map(([term, details]) => (
      <div
        key={term}
        className="flex flex-col gap-0.5 border-t border-border py-2.5"
      >
        <dt className="font-semibold">{term}</dt>
        {details.map((detail) => (
          <dd key={detail} className="m-0 text-muted">
            {detail}
          </dd>
        ))}
      </div>
    ))}
  </dl>
)

export const ForecastCard = () => (
  <figure className="m-0 flex min-w-0 flex-[1_1_400px] flex-col gap-4 rounded-3xl border border-border p-7 max-sm:p-5">
    <div className="flex flex-col gap-1">
      <span className="text-sm text-muted">
        Forecast · Marathon · 17 weeks away
      </span>
      <span className="text-[30px] leading-[1.2] font-bold tracking-[-0.015em]">
        {`3${H}31 to 3${H}49`}
      </span>
      <span className="text-md text-muted">
        {`Most likely about 3${H}40 · Fairly sure`}
      </span>
    </div>
    <div
      role="img"
      aria-label="On the day, likely between 3 hours 31 minutes and 3 hours 49 minutes, most likely about 3 hours 40 minutes, on a scale from 3 hours 10 to 4 hours 10. The stretch Target of 3 hours 35 sits inside the range, and the Target of 4 hours is slower than all of it."
      className="relative h-[60px]"
    >
      <div className="absolute inset-x-0 top-[41px] h-0.5 rounded-sm bg-border" />
      <div
        className="absolute top-[36px] h-3 rounded-md border border-run bg-run/60"
        style={{
          left: at(RANGE.low),
          width: `calc(${at(RANGE.high)} - ${at(RANGE.low)})`,
        }}
      />
      <div
        className="absolute top-[34px] -ml-2 size-4 rounded-full border-2 border-background bg-run"
        style={{ left: at(RANGE.likely) }}
      />
      {MARKS.map(({ minutes, label }) => (
        <div key={minutes}>
          <span
            className="absolute top-0 -translate-x-1/2 text-sm font-semibold whitespace-nowrap"
            style={{ left: at(minutes) }}
          >
            {label}
          </span>
          <div
            className="absolute top-[22px] bottom-1 -ml-px border-l-[1.5px] border-dashed border-foreground"
            style={{ left: at(minutes) }}
          />
        </div>
      ))}
    </div>
    <Terms rows={REASONS.map(([term, detail]) => [term, [detail]])} />
    <Caption>An example Forecast for a marathon.</Caption>
  </figure>
)

const FITNESS = [
  38, 41, 44, 42, 37, 36, 38, 41, 42, 45, 48, 51, 51, 54, 57, 56, 52,
]
const FATIGUE = [
  45, 50, 53, 30, 17, 33, 41, 47, 37, 53, 57, 61, 45, 65, 67, 47, 33,
]
const CHART_TOP = 80
const WEEKS = FITNESS.length
const x = (week: number): number => (week / (WEEKS - 1)) * 1000
const line = (values: readonly number[]): string =>
  values
    .map(
      (value, week) =>
        `${x(week).toFixed(1)},${(240 - (value / CHART_TOP) * 240).toFixed(1)}`
    )
    .join(' ')
const TIME_OFF = { from: 3, to: 5 }
const RACE = WEEKS - 1

export const LineKey = () => (
  <div className="flex gap-5 text-sm text-muted">
    <span className="flex items-center gap-2">
      <svg width="24" height="4" aria-hidden="true">
        <line
          x1="0"
          y1="2"
          x2="24"
          y2="2"
          className="stroke-fitness"
          strokeWidth="3"
        />
      </svg>
      Fitness
    </span>
    <span className="flex items-center gap-2">
      <svg width="24" height="4" aria-hidden="true">
        <line
          x1="0"
          y1="2"
          x2="24"
          y2="2"
          className="stroke-fatigue"
          strokeWidth="3"
          strokeDasharray="5 4"
        />
      </svg>
      Fatigue
    </span>
  </div>
)

export const SeasonChart = () => (
  <figure className="m-0 flex flex-col gap-2.5 rounded-3xl border border-border px-7 pt-7 pb-5 max-sm:px-5 max-sm:pt-5">
    <div className="relative h-60 max-sm:h-48">
      <svg
        role="img"
        aria-label="Over 17 weeks Fitness rises from 38 to 57 and dips during two weeks of time off; Fatigue swings higher each hard block and falls through the taper, ending below Fitness in the marathon's week."
        viewBox="0 0 1000 240"
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible"
      >
        <rect
          x={x(TIME_OFF.from)}
          y="0"
          width={x(TIME_OFF.to) - x(TIME_OFF.from)}
          height="240"
          className="fill-band"
        />
        {[60, 120, 180].map((y) => (
          <line
            key={y}
            x1="0"
            y1={y}
            x2="1000"
            y2={y}
            className="stroke-border"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <line
          x1="0"
          y1="240"
          x2="1000"
          y2="240"
          className="stroke-band"
          vectorEffect="non-scaling-stroke"
        />
        <polyline
          points={line(FATIGUE)}
          fill="none"
          className="stroke-fatigue"
          strokeWidth="2.5"
          strokeDasharray="7 5"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        <polyline
          points={line(FITNESS)}
          fill="none"
          className="stroke-fitness"
          strokeWidth="3"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        <line
          x1={x(RACE)}
          y1="0"
          x2={x(RACE)}
          y2="240"
          className="stroke-foreground"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span
        aria-hidden="true"
        className="absolute top-1.5 -translate-x-1/2 text-sm whitespace-nowrap text-muted"
        style={{
          left: `${(x((TIME_OFF.from + TIME_OFF.to) / 2) / 10).toFixed(1)}%`,
        }}
      >
        Time off
      </span>
      <span
        aria-hidden="true"
        className="absolute top-1.5 -translate-x-full pr-2 text-sm font-semibold whitespace-nowrap"
        style={{ left: `${(x(RACE) / 10).toFixed(1)}%` }}
      >
        Marathon
      </span>
    </div>
    <div aria-hidden="true" className="flex justify-between text-sm text-muted">
      <span>Week 1</span>
      <span>Week 9</span>
      <span>Week 17</span>
    </div>
    <Caption>An example season, drawn as Progress shows it.</Caption>
  </figure>
)

const MARATHON_METRES = 42_195
const STRETCH_SECONDS = STRETCH * 60

const pad = (n: number): string => String(n).padStart(2, '0')

const raceClock = (seconds: number): string => {
  const whole = Math.round(seconds)
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  return hours === 0
    ? `${minutes}:${pad(whole % 60)}`
    : `${hours}:${pad(minutes)}:${pad(whole % 60)}`
}

const splitsFor = (seconds: number) =>
  [5, 10, 15, 20, 25, 30, 35, 40, 42.195].map((km) => ({
    at: km === 42.195 ? '42.2 km' : `${km} km`,
    time: raceClock(Math.round(((km * 1000) / MARATHON_METRES) * seconds)),
  }))

const paceFor = (seconds: number): string => {
  const perKm = Math.round(seconds / (MARATHON_METRES / 1000))
  return `${Math.floor(perKm / 60)}:${pad(perKm % 60)} /km`
}

const PLANS = [
  { name: 'Minimum', seconds: TARGET * 60 },
  { name: 'Stretch', seconds: STRETCH_SECONDS },
] as const

const FUELLING = [
  ['Days before', ['Eat more carbohydrate than usual for the 2 days before']],
  ['Evening before', ['A familiar dinner, rich in carbohydrate']],
  ['Race morning', ['Breakfast about 3 hours before the start']],
  [
    'During',
    [
      '60 to 90 g of carbohydrate an hour, but only up to what you have practised in training, a little every 20 minutes',
      'Drink to thirst, usually 400 to 800 ml an hour, and never force more down',
    ],
  ],
  ['After', ['Eat and drink within the hour after you finish']],
] as const

// Radio buttons and :has() switch the plans, so the switch works before or without any JavaScript.
export const PacingPlan = () => (
  <figure className="group/pace m-0 flex min-w-0 flex-[1_1_400px] flex-col gap-3 self-start rounded-3xl border border-border p-6 max-sm:p-5">
    <span className="text-[18px] leading-6 font-bold">Pacing plan</span>
    <fieldset className="m-0 grid min-w-0 grid-cols-2 gap-1 rounded-lg border-0 bg-surface p-1 text-sm">
      <legend className="sr-only">The Target to pace for</legend>
      {PLANS.map(({ name, seconds }) => (
        <label
          key={name}
          className="cursor-pointer rounded-md border border-transparent px-2 py-1.5 text-center text-muted has-checked:border-border has-checked:bg-background has-checked:font-semibold has-checked:text-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent dark:has-checked:bg-sheet-raised"
        >
          <input
            type="radio"
            name="pace"
            value={name}
            defaultChecked={name === 'Stretch'}
            className="sr-only"
          />
          {name} {raceClock(seconds)}
        </label>
      ))}
    </fieldset>
    {PLANS.map(({ name, seconds }) => (
      <div
        key={name}
        className={`hidden flex-col gap-3 ${name === 'Stretch' ? 'group-has-[[value=Stretch]:checked]/pace:flex' : 'group-has-[[value=Minimum]:checked]/pace:flex'}`}
      >
        <dl className="m-0 grid grid-cols-2 gap-2">
          {[
            ['Steady pace', paceFor(seconds)],
            ['Finish', raceClock(seconds)],
          ].map(([label, value]) => (
            <div key={label} className="flex flex-col gap-0.5">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="m-0 text-[18px] leading-6 font-semibold">
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <ol className="m-0 grid list-none grid-cols-3 gap-2 p-0">
          {splitsFor(seconds).map((split) => (
            <li
              key={split.at}
              className="flex flex-col gap-0.5 rounded-md bg-surface px-3 py-2.5"
            >
              <span className="text-sm text-muted">{split.at}</span>
              <span className="text-[16px] leading-6 font-semibold">
                {split.time}
              </span>
            </li>
          ))}
        </ol>
      </div>
    ))}
    <Caption>An example plan for a marathon.</Caption>
  </figure>
)

export const FuellingChecklist = () => (
  <figure className="m-0 flex min-w-0 flex-[1_1_400px] flex-col gap-1 rounded-3xl border border-border p-6 max-sm:p-5">
    <span className="pb-1.5 text-[18px] leading-6 font-bold">
      Fuelling checklist
    </span>
    <Terms rows={FUELLING} />
    <Caption>An example checklist for the same marathon.</Caption>
  </figure>
)

const RESULT_SECONDS = 3 * 3600 + 37 * 60 + 12
const BAR_LOW = RANGE.low * 60
const BAR_HIGH = TARGET * 60
const BAR_MARGIN = (BAR_HIGH - BAR_LOW) / 6
const onBar = (seconds: number): string =>
  `${(((seconds - BAR_LOW + BAR_MARGIN) / (BAR_HIGH - BAR_LOW + 2 * BAR_MARGIN)) * 100).toFixed(1)}%`

export const RaceResult = () => (
  <figure className="m-0 flex min-w-0 flex-[999_1_520px] flex-col gap-3.5 rounded-3xl border border-border p-6 max-sm:p-5">
    <span className="text-sm text-muted">Marathon · your result</span>
    <span className="text-5xl leading-none font-bold tracking-[-0.02em]">
      {raceClock(RESULT_SECONDS)}
    </span>
    <p className="m-0 text-md leading-[1.5]">
      {`Inside your Forecast, and under your 4${H}00 Target.`}
    </p>
    <div className="flex flex-col gap-3">
      <div
        role="img"
        aria-label="3:37:12, inside the Forecast of 3 h 31 to 3 h 49, under the 4 h 00 Target, slower than the 3 h 35 stretch Target."
        className="relative h-10"
      >
        <div className="absolute inset-x-0 top-[18px] h-1 rounded-sm bg-surface" />
        <div
          className="absolute top-3.5 h-3 rounded-md bg-band"
          style={{
            left: onBar(RANGE.low * 60),
            width: `calc(${onBar(RANGE.high * 60)} - ${onBar(RANGE.low * 60)})`,
          }}
        />
        {[TARGET, STRETCH].map((minutes) => (
          <div
            key={minutes}
            className="absolute top-2 -ml-px h-6 w-0.5 bg-muted"
            style={{ left: onBar(minutes * 60) }}
          />
        ))}
        <div
          className="absolute top-[5px] -ml-[15px] size-[30px] rounded-full border-[3px] border-background bg-foreground"
          style={{ left: onBar(RESULT_SECONDS) }}
        />
      </div>
      <div
        aria-hidden="true"
        className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm text-muted"
      >
        <span>
          Forecast{' '}
          <span className="font-semibold text-foreground">{`3${H}31 to 3${H}49`}</span>
        </span>
        <span className="flex flex-wrap gap-x-4 gap-y-1">
          <span>
            Target{' '}
            <span className="font-semibold text-foreground">{`4${H}00`}</span>
          </span>
          <span>
            Stretch{' '}
            <span className="font-semibold text-foreground">{`3${H}35`}</span>
          </span>
        </span>
      </div>
    </div>
    <p className="m-0 text-md leading-[1.5] text-muted">
      Your next running Goal Event&apos;s Forecast will count this race
      alongside your training.
    </p>
    <div className="flex flex-col gap-1 rounded-2xl border border-sheet-border px-4 py-3.5">
      <span className="text-sm font-semibold text-muted">
        Recovery, waiting for you
      </span>
      <span className="text-[16px] leading-6 font-semibold">
        15 easy days, then back to your plan
      </span>
      <span className="text-md leading-[1.5] text-muted">
        {`Sized to your race of 3${H}37. No running until Tuesday\u00a028 April, and nothing hard until Tuesday\u00a05 May.`}
      </span>
    </div>
    <Caption>An example race and its recovery.</Caption>
  </figure>
)
