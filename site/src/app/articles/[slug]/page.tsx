import { notFound } from 'vinext/shims/navigation'
import { articles, season } from 'virtual:content'

import { headOf, PostingData } from '../../../content/head'
import {
  BackLink,
  JoinSection,
  READING,
  MEASURE,
  PROSE,
  STANDFIRST,
  TITLE,
} from '../../../content/parts'
import { dayMonthYear } from '../../../content/season'
import { ARTICLES, AUTHOR, SEASON_LOG } from '../../../content/site'
import { SiteFooter } from '../../../home/site-footer'
import { SiteHeader } from '../../../home/site-header'
import { COLUMN } from '../../../home/styles'

interface Props {
  readonly params: Promise<{ readonly slug: string }>
}

export const revalidate = 300
export const dynamicParams = false
export const generateStaticParams = () => articles.map(({ slug }) => ({ slug }))

const find = async ({ params }: Props) => {
  const { slug } = await params
  return articles.find((article) => article.slug === slug)
}
const pathOf = (slug: string) => `${ARTICLES.path}/${slug}`

export const generateMetadata = async (props: Props) => {
  const article = await find(props)
  return article === undefined
    ? {}
    : headOf({ ...article, path: pathOf(article.slug), section: ARTICLES })
}

const NEXT =
  'flex min-h-14 items-center py-3 justify-between gap-4 border-t border-border text-[16px] font-medium text-foreground no-underline hover:text-accent'

const ArticlePage = async (props: Props) => {
  const article = await find(props)
  if (article === undefined) notFound()
  const { Body, title, description, date, share, minutes, slug } = article
  const others = articles.filter((other) => other.slug !== slug).slice(0, 3)
  return (
    <>
      <PostingData
        {...{ title, description, date, share }}
        path={pathOf(slug)}
      />
      <SiteHeader current={ARTICLES} />
      <main className={READING}>
        <article className={`${COLUMN} flex flex-col gap-5 pt-6 pb-16`}>
          <BackLink section={ARTICLES} />
          <h1 className={TITLE}>{title}</h1>
          <p className={STANDFIRST}>{description}</p>
          <p className="m-0 border-b border-border pb-8 text-md text-muted">
            {AUTHOR} · <time dateTime={date}>{dayMonthYear(date)}</time> ·{' '}
            {minutes} min
          </p>
          <div className={`${MEASURE} flex flex-col gap-5`}>
            <Body components={PROSE} />
          </div>
        </article>
        {others.length === 0 && season === undefined ? null : (
          <section className="border-t border-border">
            <div className={`${COLUMN} pt-12 pb-8`}>
              <h2 className="m-0 mb-4 text-xl font-bold">Read next</h2>
              {others.map((other) => (
                <a key={other.slug} href={pathOf(other.slug)} className={NEXT}>
                  <span>{other.title}</span>
                  <span className="shrink-0 text-sm font-normal text-muted">
                    {other.minutes} min
                  </span>
                </a>
              ))}
              {season === undefined ? null : (
                <a href={SEASON_LOG.path} className={NEXT}>
                  The season log: one real season, week by week
                </a>
              )}
            </div>
          </section>
        )}
        <JoinSection title="Join the beta">
          Invites go out a few at a time. iPhone only for now, and you&apos;ll
          need an Intervals.icu account.
        </JoinSection>
      </main>
      <SiteFooter feed={ARTICLES.feed} />
    </>
  )
}

export default ArticlePage
