import { notFound } from 'vinext/shims/navigation'
import { entries, season } from 'virtual:content'

import { headOf } from '../../content/head'
import { JoinSection, READING, STANDFIRST, TITLE } from '../../content/parts'
import { weekDates, weekOf } from '../../content/season'
import { SeasonCard } from '../../content/season-card'
import { SEASON_LOG } from '../../content/site'
import { SiteFooter } from '../../home/site-footer'
import { SiteHeader } from '../../home/site-header'
import { COLUMN } from '../../home/styles'

// The card counts down to each race, so the page is made again through the day.
export const revalidate = 300

export const generateMetadata = () =>
  season === undefined
    ? {}
    : headOf({
        path: SEASON_LOG.path,
        title: season.title,
        description: season.description,
        section: SEASON_LOG,
        share: season.share,
      })

const SeasonLog = () => {
  if (season === undefined) notFound()
  const { starts } = season
  return (
    <>
      <SiteHeader current={SEASON_LOG} />
      <main className={READING}>
        <div
          className={`${COLUMN} flex flex-col gap-[18px] pt-14 pb-10 max-sm:pt-8`}
        >
          <h1 className={TITLE}>{season.title}</h1>
          <p className={STANDFIRST}>{season.description}</p>
        </div>
        <div className={`${COLUMN} pb-14`}>
          <SeasonCard season={season} entries={entries} />
        </div>
        <section className={`${COLUMN} pb-14`}>
          <h2 className="m-0 mb-5 text-3xl font-bold tracking-[-0.02em]">
            Week by week
          </h2>
          {entries.map(({ slug, title, description, week }) => (
            <article
              key={slug}
              className="flex flex-wrap gap-x-8 gap-y-1.5 border-t border-border py-6"
            >
              <p className="m-0 flex-[0_0_140px] pt-[3px] text-sm leading-[1.6] text-muted">
                <span className="font-semibold text-foreground">
                  Week {weekOf({ starts }, week)}
                </span>
                <br />
                {weekDates(week)}
              </p>
              <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-1.5">
                <h3 className="m-0 text-xl font-semibold text-balance">
                  <a
                    href={`${SEASON_LOG.path}/${slug}`}
                    className="text-foreground no-underline hover:text-accent"
                  >
                    {title}
                  </a>
                </h3>
                <p className="m-0 text-[16px] leading-[1.6] text-pretty text-muted">
                  {description}
                </p>
              </div>
            </article>
          ))}
        </section>
        <JoinSection title="Get each week by email">
          You join the beta waitlist, and the log comes along if you tick the
          box.
        </JoinSection>
      </main>
      <SiteFooter feed={SEASON_LOG.feed} />
    </>
  )
}

export default SeasonLog
