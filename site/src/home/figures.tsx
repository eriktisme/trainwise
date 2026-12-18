/*
 * The page's figures, drawn from the app's own colours rather than
 * screenshots. Every number in them is an example: one marathon 17 weeks
 * away, with a Target of 3:40.
 */

// The Forecast's scale, 3:10 to 4:10, in minutes.
const SCALE_FROM = 190
const SCALE_TO = 250
const at = (minutes: number): string =>
  `${(((minutes - SCALE_FROM) / (SCALE_TO - SCALE_FROM)) * 100).toFixed(1)}%`

const RANGE = { low: 211, likely: 220, high: 229 }
const STRETCH = 200
const MINIMUM = 240

const REASONS = [
  ['Rests on', 'Your threshold pace, from runs in the last six weeks.'],
  [
    'Holds back',
    'Your longest run is 2 h 10, short of the 3 h the race needs.',
  ],
  ['Would help', 'The longer long runs already in your Build.'],
] as const

export const ForecastCard = () => (
  <figure className="m-0 flex min-w-0 flex-[1_1_400px] flex-col gap-4 rounded-3xl border border-border p-7 max-sm:p-5">
    <figcaption className="flex flex-col gap-1">
      <span className="text-sm text-muted">
        Forecast · Marathon · 17 weeks away
      </span>
      <span className="text-[30px] leading-[1.2] font-bold tracking-[-0.015em]">
        3:31 to 3:49
      </span>
      <span className="text-md text-muted">
        Most likely 3:40 · moderately sure
      </span>
    </figcaption>
    <div
      role="img"
      aria-label="Range 3:31 to 3:49 on a scale from 3:10 to 4:10, most likely 3:40, with the stretch Target 3:20 and the minimum Target 4:00 marked."
      className="flex flex-col gap-1.5"
    >
      <div className="relative h-12">
        <div className="absolute inset-x-0 top-[22px] h-1 rounded-sm bg-border" />
        <div
          className="absolute top-3.5 h-5 rounded-[10px] bg-accent"
          style={{
            left: at(RANGE.low),
            width: `calc(${at(RANGE.high)} - ${at(RANGE.low)})`,
          }}
        />
        <div
          className="absolute top-2.5 -ml-[1.5px] h-7 w-[3px] rounded-sm bg-background"
          style={{ left: at(RANGE.likely) }}
        />
        {[STRETCH, MINIMUM].map((minutes) => (
          <div
            key={minutes}
            className="absolute inset-y-1 border-l-2 border-dashed border-muted"
            style={{ left: at(minutes) }}
          />
        ))}
      </div>
      <div className="relative h-[18px] text-sm text-muted">
        <span
          className="absolute -translate-x-1/2 whitespace-nowrap"
          style={{ left: at(STRETCH) }}
        >
          3:20 stretch
        </span>
        <span
          className="absolute -translate-x-1/2 whitespace-nowrap"
          style={{ left: at(MINIMUM) }}
        >
          4:00 minimum
        </span>
      </div>
    </div>
    <dl className="m-0 flex flex-col border-t border-border text-md leading-[1.5]">
      {REASONS.map(([term, detail], index) => (
        <div
          key={term}
          className={`flex gap-2.5 py-2.5 ${index > 0 ? 'border-t border-border' : ''}`}
        >
          <dt className="w-[84px] shrink-0 font-semibold">{term}</dt>
          <dd className="m-0 text-muted">{detail}</dd>
        </div>
      ))}
    </dl>
  </figure>
)

// Weekly Fitness and Fatigue over an example season of 19 weeks.
const FITNESS = [
  38, 41, 44, 42, 37, 36, 38, 41, 42, 45, 48, 51, 51, 54, 57, 56, 52, 46, 44,
]
const FATIGUE = [
  45, 50, 53, 30, 17, 33, 41, 47, 37, 53, 57, 61, 45, 65, 67, 47, 33, 45, 40,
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
// Weeks counted from 0: two weeks off from week 4, and the marathon in week 17.
const TIME_OFF = 3
const RACE = 16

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
        aria-label="Over 19 weeks Fitness rises from 38 to 57 and dips during two weeks of time off; Fatigue swings higher each hard block and falls through the taper, ending below Fitness in the marathon's week."
        viewBox="0 0 1000 240"
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible"
      >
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
        <rect
          x={x(TIME_OFF)}
          y="0"
          width={x(TIME_OFF + 1) - x(TIME_OFF)}
          height="240"
          className="fill-surface"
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
        className="absolute top-1.5 -translate-x-1/2 text-xs whitespace-nowrap text-muted"
        style={{ left: `${(x(TIME_OFF + 0.5) / 10).toFixed(1)}%` }}
      >
        Time off
      </span>
      <span
        aria-hidden="true"
        className="absolute top-1.5 -translate-x-full pr-2 text-xs font-semibold whitespace-nowrap"
        style={{ left: `${(x(RACE) / 10).toFixed(1)}%` }}
      >
        Marathon
      </span>
    </div>
    <div aria-hidden="true" className="flex justify-between text-xs text-muted">
      <span>Week 1</span>
      <span>Week 10</span>
      <span>Week 19</span>
    </div>
    <figcaption className="text-sm text-muted">
      An example season, drawn as Progress shows it.
    </figcaption>
  </figure>
)

// A 3:40 marathon at an even pace.
const TARGET_SECONDS = 3 * 3600 + 40 * 60
const MARATHON_KM = 42.195
const PER_KM = TARGET_SECONDS / MARATHON_KM

const clock = (seconds: number): string => {
  const whole = Math.round(seconds)
  const hours = Math.floor(whole / 3600)
  const minutes = String(Math.floor((whole % 3600) / 60)).padStart(2, '0')
  const rest = String(whole % 60).padStart(2, '0')
  return `${hours}:${minutes}:${rest}`
}

const SPLITS = [
  ...[5, 10, 15, 20, 25, 30, 35, 40].map((km) => ({
    at: `${km} km`,
    time: clock(km * PER_KM),
  })),
  { at: 'Finish', time: clock(TARGET_SECONDS) },
]

const PACE = `${Math.floor(Math.round(PER_KM) / 60)}:${String(Math.round(PER_KM) % 60).padStart(2, '0')} /km`

// In the words the app's Race Week uses, for a race of about three and a half hours.
const FUELLING = [
  ['Days before', 'Eat more carbohydrate than usual for the 2 days before'],
  ['Evening before', 'A familiar dinner, rich in carbohydrate'],
  ['Race morning', 'Breakfast about 3 hours before the start'],
  [
    'During',
    '60 to 90 g of carbohydrate an hour, but only up to what you have practised in training, a little every 20 minutes',
  ],
  [
    'During',
    'Drink to thirst, usually 400 to 800 ml an hour, and never force more down',
  ],
  ['After', 'Eat and drink within the hour after you finish'],
] as const

export const PacingPlan = () => (
  <figure className="m-0 flex min-w-0 flex-[1_1_400px] flex-col gap-3 self-start rounded-3xl border border-border p-6 max-sm:p-5">
    <figcaption className="flex flex-wrap items-baseline justify-between gap-3">
      <span className="text-[18px] leading-6 font-bold">
        Pacing plan · 3:40
      </span>
      <span className="text-md text-muted">{PACE}</span>
    </figcaption>
    <ol className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2 p-0">
      {SPLITS.map((split) => (
        <li
          key={split.at}
          className="flex flex-col gap-0.5 rounded-md bg-surface px-3 py-2.5"
        >
          <span className="text-xs text-muted">{split.at}</span>
          <span className="text-[16px] leading-6 font-semibold">
            {split.time}
          </span>
        </li>
      ))}
    </ol>
  </figure>
)

export const FuellingChecklist = () => (
  <figure className="m-0 flex min-w-0 flex-[1_1_400px] flex-col gap-1 rounded-3xl border border-border p-6 max-sm:p-5">
    <figcaption className="pb-1.5 text-[18px] leading-6 font-bold">
      Fuelling checklist
    </figcaption>
    <ul className="m-0 list-none p-0">
      {FUELLING.map(([when, what]) => (
        <li
          key={what}
          className="flex gap-3 border-t border-border py-2.5 text-md leading-[1.5]"
        >
          <span className="w-[104px] shrink-0 text-muted">{when}</span>
          <span>{what}</span>
        </li>
      ))}
    </ul>
  </figure>
)

// The result, 3:37:12, against the same range.
const RESULT = 217.2

export const RaceResult = () => (
  <figure className="m-0 flex min-w-0 flex-[999_1_520px] flex-col gap-3.5 rounded-2xl bg-surface p-6 max-sm:p-5">
    <div className="flex flex-wrap items-baseline justify-between gap-3">
      <span className="text-sm text-muted">Marathon · your result</span>
      <span className="flex items-center gap-1.5 text-md font-semibold text-positive">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="8" className="fill-positive" />
          <path
            d="M4.6 8.2 L7 10.5 L11.4 5.8"
            fill="none"
            className="stroke-background"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        Minimum Target reached
      </span>
    </div>
    <span className="text-5xl leading-none font-bold tracking-[-0.02em]">
      3:37:12
    </span>
    <div
      role="img"
      aria-label="Result 3:37 inside the Forecast range 3:31 to 3:49."
      className="relative h-7"
    >
      <div className="absolute inset-x-0 top-3 h-1 rounded-sm bg-band" />
      <div
        className="absolute top-1.5 h-4 rounded-lg bg-zone-2"
        style={{
          left: at(RANGE.low),
          width: `calc(${at(RANGE.high)} - ${at(RANGE.low)})`,
        }}
      />
      <div
        className="absolute top-0.5 -ml-3 size-6 rounded-full border-[3px] border-surface bg-accent"
        style={{ left: at(RESULT) }}
      />
    </div>
    <p className="m-0 text-md leading-[1.5]">
      Three minutes faster than likely. Later Forecasts take this race into
      account.
    </p>
    <div className="flex flex-col gap-1 rounded-lg bg-background px-4 py-3.5 dark:bg-sheet-raised">
      <span className="text-sm text-muted">
        Proposed change · waits for you
      </span>
      <span className="text-[16px] leading-6 font-semibold">
        Nine easy days to recover
      </span>
      <span className="text-md leading-[1.5] text-muted">
        Sized to a race of over three and a half hours. The ride in 13 days
        keeps the plan it already has.
      </span>
    </div>
    <figcaption className="text-sm text-muted">Example numbers.</figcaption>
  </figure>
)
