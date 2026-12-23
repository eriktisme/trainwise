import { notFound } from 'vinext/shims/navigation'
import { entries, season } from 'virtual:content'

import { headOf, PostingData } from '../../../content/head'
import {
  BackLink,
  JoinSection,
  READING,
  MEASURE,
  PROSE,
  TITLE,
} from '../../../content/parts'
import type { Forecast } from '../../../content/schema'
import { weekDates, weekOf } from '../../../content/season'
import { SEASON_LOG } from '../../../content/site'
import type { Entry } from '../../../content/types'
import { SiteFooter } from '../../../home/site-footer'
import { SiteHeader } from '../../../home/site-header'
import { COLUMN } from '../../../home/styles'

interface Props {
  readonly params: Promise<{ readonly slug: string }>
}

export const revalidate = 300
export const dynamicParams = false
export const generateStaticParams = () => entries.map(({ slug }) => ({ slug }))

const find = async ({ params }: Props) => {
  const { slug } = await params
  return entries.find((entry) => entry.slug === slug)
}
const pathOf = (slug: string) => `${SEASON_LOG.path}/${slug}`

export const generateMetadata = async (props: Props) => {
  const entry = await find(props)
  return entry === undefined
    ? {}
    : headOf({ ...entry, path: pathOf(entry.slug), section: SEASON_LOG })
}

const Fact = ({
  name,
  value,
  note,
}: {
  readonly name: string
  readonly value: string
  readonly note: string
}) => (
  <div className="flex flex-[1_1_150px] flex-col gap-0.5">
    <dt className="text-sm text-muted">{name}</dt>
    <dd className="m-0 text-xl font-bold">{value}</dd>
    <dd className="m-0 text-sm text-pretty text-muted">{note}</dd>
  </div>
)

const inWords = (forecast: Forecast) =>
  'notYet' in forecast
    ? { value: 'Not yet', note: forecast.notYet }
    : { value: forecast.range, note: forecast.sure }

const Neighbour = ({
  entry,
  week,
  side,
}: {
  readonly entry: Entry | undefined
  readonly week: number
  readonly side: 'before' | 'after'
}) =>
  entry === undefined ? null : (
    <a
      href={pathOf(entry.slug)}
      className={`flex min-h-11 flex-[0_1_300px] flex-col gap-1 text-foreground no-underline hover:text-accent ${side === 'after' ? 'ml-auto text-right max-sm:ml-0 max-sm:text-left' : ''}`}
    >
      <span className="text-sm text-muted">
        {side === 'before' ? `← Week ${week}` : `Week ${week} →`}
      </span>
      <span className="text-[16px] leading-6 font-semibold text-balance">
        {entry.title}
      </span>
    </a>
  )

const EntryPage = async (props: Props) => {
  const entry = await find(props)
  if (entry === undefined || season === undefined) notFound()
  const { starts } = season
  const { Body, title, description, date, share, slug, week } = entry
  const index = entries.indexOf(entry)
  const [after, before] = [entries[index - 1], entries[index + 1]]
  const numberOf = (other: Entry | undefined) =>
    other === undefined ? 0 : weekOf({ starts }, other.week)
  return (
    <>
      <PostingData
        {...{ title, description, date, share }}
        path={pathOf(slug)}
      />
      <SiteHeader current={SEASON_LOG} />
      <main className={READING}>
        <article className={`${COLUMN} flex flex-col gap-5 pt-6 pb-14`}>
          <BackLink section={SEASON_LOG} />
          <p className="m-0 text-md text-muted">
            <span className="font-semibold text-foreground">
              Week {weekOf(season, week)}
            </span>{' '}
            · {weekDates(week)} {week.slice(0, 4)}
          </p>
          <h1 className={TITLE}>{title}</h1>
          <dl className="m-0 my-2 flex flex-wrap gap-5 border-y border-border py-5">
            <Fact
              name="Trained"
              value={entry.trained}
              note={`of ${entry.planned} planned`}
            />
            {season.races.flatMap(({ key, name }) => {
              const forecast = entry.forecasts[key]
              return forecast === undefined
                ? []
                : [
                    <Fact
                      key={key}
                      name={`${name} Forecast`}
                      {...inWords(forecast)}
                    />,
                  ]
            })}
          </dl>
          <div className={`${MEASURE} flex flex-col gap-5`}>
            <Body components={PROSE} />
          </div>
        </article>
        {before === undefined && after === undefined ? null : (
          <nav aria-label="Other weeks" className={`${COLUMN} pb-14`}>
            <div className="flex flex-wrap gap-x-8 gap-y-4 border-t border-border pt-5">
              <Neighbour entry={before} week={numberOf(before)} side="before" />
              <Neighbour entry={after} week={numberOf(after)} side="after" />
            </div>
          </nav>
        )}
        <JoinSection title="Get the next week by email">
          You join the beta waitlist, and the log comes along if you tick the
          box.
        </JoinSection>
      </main>
      <SiteFooter feed={SEASON_LOG.feed} />
    </>
  )
}

export default EntryPage
