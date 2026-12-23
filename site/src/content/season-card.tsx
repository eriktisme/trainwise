import {
  lastForecast,
  countdown,
  dayMonth,
  seasonWeeks,
  today,
  weekOf,
} from './season'
import type { EntryMeta, Season } from './schema'

type Phase = Season['phases'][number]['name']

const FILLS: Readonly<Record<Phase, string>> = {
  Base: 'bg-zone-1 dark:bg-zone-2',
  Build: 'bg-zone-2 dark:bg-zone-3',
  Peak: 'bg-zone-3 dark:bg-zone-4',
  Taper: 'bg-zone-4 dark:bg-zone-5',
  Recovery: 'bg-zone-1 dark:bg-zone-2',
  'Time off': 'bg-band',
}

const SeasonStrip = ({
  season,
  now,
}: {
  readonly season: Season
  readonly now: number
}) => {
  const weeks = seasonWeeks(season)
  const races = weeks.flatMap(({ number, race }) =>
    race === undefined ? [] : [`${race} is in week ${number}.`]
  )
  return (
    <div className="flex flex-col gap-2.5">
      <div
        role="img"
        aria-label={[`A season of ${weeks.length} weeks.`, ...races].join(' ')}
        className="flex h-12 items-end gap-[3px]"
      >
        {weeks.map(({ number, phase, race }) => (
          <span
            key={number}
            className={`min-w-0 flex-1 rounded-[3px] ${race === undefined ? `h-6 ${FILLS[phase]} ${number > now ? 'opacity-45' : ''}` : 'h-11 bg-foreground'} ${number === now ? 'ring-2 ring-foreground ring-offset-2 ring-offset-background' : ''}`}
          />
        ))}
      </div>
      <div className="flex justify-between gap-3 text-sm text-muted">
        <span>{dayMonth(season.starts).split(' ')[1]}</span>
        <span className="text-right">
          {season.races.map(({ name }) => name).join(', then ')}
        </span>
      </div>
    </div>
  )
}

const LABEL = 'text-sm text-muted'
const VALUE =
  'text-2xl leading-[34px] font-bold whitespace-nowrap max-sm:text-xl max-sm:leading-[34px]'

const RaceRow = ({
  race,
  entries,
  day,
}: {
  readonly race: Season['races'][number]
  readonly entries: readonly EntryMeta[]
  readonly day: string
}) => {
  const published = lastForecast(race, entries)
  const away = countdown(day, race.date)
  return (
    <div className="flex flex-col gap-3.5 border-t border-border py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="m-0 text-[16px] leading-6 font-semibold">{race.name}</h3>
        <span className={LABEL}>
          {dayMonth(race.date)}
          {away === undefined ? null : ` · ${away}`}
        </span>
      </div>
      <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-4">
        <div className="flex flex-col gap-1">
          <dt className={LABEL}>Forecast</dt>
          {published === undefined || 'notYet' in published.forecast ? (
            <>
              <dd className={`m-0 ${VALUE}`}>Not yet</dd>
              {published !== undefined && 'notYet' in published.forecast ? (
                <dd className={`m-0 ${LABEL}`}>{published.forecast.notYet}</dd>
              ) : null}
            </>
          ) : (
            <>
              <dd className={`m-0 ${VALUE}`}>{published.forecast.range}</dd>
              <dd className={`m-0 ${LABEL}`}>
                {published.forecast.sure}. Published {dayMonth(published.date)}.
              </dd>
            </>
          )}
        </div>
        <div className="flex flex-col gap-1">
          <dt className={LABEL}>Result</dt>
          {race.result === undefined ? (
            <>
              <dd
                aria-hidden="true"
                className="m-0 box-border h-[34px] w-24 rounded-[8px] border-[1.5px] border-dashed border-muted"
              />
              <dd className={`m-0 ${LABEL}`}>
                Filled in after the race, whatever it is.
              </dd>
            </>
          ) : (
            <>
              <dd className={`m-0 ${VALUE}`}>{race.result.time}</dd>
              <dd className={`m-0 ${LABEL}`}>{race.result.note}</dd>
            </>
          )}
        </div>
      </dl>
    </div>
  )
}

/** The season so far, and each race's Forecast beside the result it is judged by. */
export const SeasonCard = ({
  season,
  entries,
}: {
  readonly season: Season
  readonly entries: readonly EntryMeta[]
}) => {
  const day = today()
  const now = weekOf(season, day)
  const weeks = seasonWeeks(season)
  const phase = weeks[now - 1]?.phase
  return (
    <div className="flex flex-col gap-5 rounded-3xl border border-border px-7 pt-7 pb-1 max-sm:px-5 max-sm:pt-5">
      <p className={`m-0 ${LABEL}`}>
        {phase === undefined ? (
          <span className="font-semibold text-foreground">
            {weeks.length} weeks
          </span>
        ) : (
          <>
            <span className="font-semibold text-foreground">
              Week {now} of {weeks.length}
            </span>{' '}
            · {phase}
          </>
        )}
      </p>
      <SeasonStrip season={season} now={now} />
      <div>
        {season.races.map((race) => (
          <RaceRow key={race.key} race={race} entries={entries} day={day} />
        ))}
      </div>
    </div>
  )
}
