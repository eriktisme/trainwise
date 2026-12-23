import { notFound } from 'vinext/shims/navigation'
import { articles } from 'virtual:content'

import { headOf } from '../../content/head'
import {
  MEASURE,
  JoinSection,
  READING,
  TITLE,
  WeekFigure,
} from '../../content/parts'
import { dayMonthYear } from '../../content/season'
import { ARTICLES } from '../../content/site'
import type { Article } from '../../content/types'
import { SiteFooter } from '../../home/site-footer'
import { SiteHeader } from '../../home/site-header'
import { COLUMN } from '../../home/styles'

export const revalidate = 300

export const metadata = headOf({
  path: ARTICLES.path,
  title: 'Articles',
  description:
    'How TrainWise plans running, riding and strength together, and what it does when a week goes wrong.',
  section: ARTICLES,
})

const Published = ({ article }: { readonly article: Article }) => (
  <p className="m-0 text-sm text-muted">
    <time dateTime={article.date}>{dayMonthYear(article.date)}</time> ·{' '}
    {article.minutes} min
  </p>
)

const LINK = 'text-foreground no-underline hover:text-accent'

const Articles = () => {
  const [newest, ...older] = articles
  if (newest === undefined) notFound()
  return (
    <>
      <SiteHeader current={ARTICLES} />
      <main className={READING}>
        <div
          className={`${COLUMN} flex flex-wrap items-end justify-between gap-x-6 gap-y-2 pt-14 pb-10 max-sm:pt-8`}
        >
          <h1 className={TITLE}>Articles</h1>
          <a
            href={ARTICLES.feed}
            className="flex min-h-11 items-center text-md font-semibold text-accent underline underline-offset-[3px]"
          >
            Subscribe with RSS
          </a>
        </div>
        <div className={`${COLUMN} pb-10`}>
          <article className="flex flex-col gap-3.5 pb-10">
            <WeekFigure days={newest.figure} />
            <h2 className="m-0 mt-1.5 text-4xl font-bold tracking-[-0.02em] text-balance">
              <a href={`${ARTICLES.path}/${newest.slug}`} className={LINK}>
                {newest.title}
              </a>
            </h2>
            <p
              className={`${MEASURE} m-0 text-lg leading-[1.6] text-pretty text-muted`}
            >
              {newest.description}
            </p>
            <Published article={newest} />
          </article>
          {older.map((article) => (
            <article
              key={article.slug}
              className="flex flex-wrap gap-x-7 gap-y-4 border-t border-border py-7"
            >
              <div className="flex-[1_1_200px]">
                <WeekFigure days={article.figure} size="small" />
              </div>
              <div className="flex min-w-0 flex-[3_1_300px] flex-col gap-2">
                <h2 className="m-0 text-xl font-semibold text-balance">
                  <a href={`${ARTICLES.path}/${article.slug}`} className={LINK}>
                    {article.title}
                  </a>
                </h2>
                <p className="m-0 text-[16px] leading-[1.6] text-pretty text-muted">
                  {article.description}
                </p>
                <Published article={article} />
              </div>
            </article>
          ))}
        </div>
        <JoinSection title="Join the beta">
          Invites go out a few at a time. iPhone only for now, and you&apos;ll
          need an Intervals.icu account.
        </JoinSection>
      </main>
      <SiteFooter feed={ARTICLES.feed} />
    </>
  )
}

export default Articles
