import type { ComponentProps, ReactNode } from 'react'

import { COLUMN, HEADING, LEAD } from '../home/styles'
import { WaitlistForm } from '../waitlist/waitlist-form'
import type { FigureDay } from './schema'
import type { Section } from './site'

/** How wide running text gets inside the page's column, so a line stays easy to read. */
export const MEASURE = 'w-full max-w-[720px]'
// Quiet's tabular figures also widen a hyphen, which running text is full of.
export const READING = '[font-feature-settings:normal]'
export const TITLE =
  'm-0 max-w-[800px] text-[44px] leading-[1.15] font-bold tracking-[-0.025em] text-balance max-sm:text-[32px]'
export const STANDFIRST =
  'm-0 max-w-[720px] text-[18px] leading-[1.6] text-pretty text-muted'

export const BackLink = ({ section }: { readonly section: Section }) => (
  <a
    href={section.path}
    className="flex min-h-11 items-center self-start text-md text-muted no-underline hover:text-accent"
  >
    <span aria-hidden="true">←&nbsp;</span>
    {section.name}
  </a>
)

export const JoinSection = ({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}) => (
  <section id="join" className="border-t border-border">
    <div
      className={`${COLUMN} flex flex-wrap items-start justify-between gap-x-12 gap-y-6 py-16 max-sm:py-14`}
    >
      <div className="flex flex-[1_1_320px] flex-col gap-2.5">
        <h2 className={HEADING}>{title}</h2>
        <p className={`${LEAD} max-w-[420px] text-pretty`}>{children}</p>
      </div>
      <div className="min-w-0 flex-[1_1_420px]">
        <WaitlistForm place="foot" />
      </div>
    </div>
  </section>
)

const FILLS = [
  'bg-band',
  'bg-zone-1 dark:bg-zone-2',
  'bg-zone-2 dark:bg-zone-3',
  'bg-zone-3 dark:bg-zone-4',
  'bg-zone-4 dark:bg-zone-5',
  'bg-zone-4 dark:bg-zone-5',
] as const

/** A Week as seven bars, the harder the taller, with a missed Workout as an empty one. */
export const WeekFigure = ({
  days,
  size = 'large',
}: {
  readonly days: readonly FigureDay[]
  readonly size?: 'large' | 'small'
}) => (
  <div
    aria-hidden="true"
    className={`box-border flex items-end gap-1.5 rounded-xl bg-surface px-6 py-5 ${size === 'large' ? 'h-[240px] max-sm:h-[180px]' : 'h-[130px]'}`}
  >
    {days.map((day, index) => (
      <span
        // oxlint-disable-next-line react/no-array-index-key -- a day of the week is its place in it
        key={index}
        style={{
          height: day === 'missed' ? '80%' : `${Math.max(day * 20, 3)}%`,
        }}
        className={`box-border flex-1 rounded-[4px] ${day === 'missed' ? 'border-[1.5px] border-dashed border-muted' : FILLS[day]}`}
      />
    ))}
  </div>
)

const Figure = ({
  caption,
  children,
}: {
  readonly caption: string
  readonly children: ReactNode
}) => (
  <figure className="m-0 my-3 flex flex-col gap-2.5">
    {children}
    <figcaption className="text-md leading-[1.5] text-muted">
      {caption}
    </figcaption>
  </figure>
)

/** What an article's or an entry's Markdown is drawn with, and the figures it may use. */
export const PROSE = {
  Figure,
  WeekFigure,
  h2: ({ children, ...props }: ComponentProps<'h2'>) => (
    <h2
      {...props}
      className="m-0 mt-4 scroll-mt-6 text-2xl font-bold tracking-[-0.015em]"
    >
      {children}
    </h2>
  ),
  h3: ({ children, ...props }: ComponentProps<'h3'>) => (
    <h3 {...props} className="m-0 mt-2 scroll-mt-6 text-lg font-semibold">
      {children}
    </h3>
  ),
  p: (props: ComponentProps<'p'>) => (
    <p {...props} className="m-0 text-lg leading-[1.7] text-pretty" />
  ),
  ul: (props: ComponentProps<'ul'>) => (
    <ul
      {...props}
      className="m-0 flex list-disc flex-col gap-2 pl-5 text-lg leading-[1.7]"
    />
  ),
  ol: (props: ComponentProps<'ol'>) => (
    <ol
      {...props}
      className="m-0 flex list-decimal flex-col gap-2 pl-6 text-lg leading-[1.7]"
    />
  ),
  a: ({ children, ...props }: ComponentProps<'a'>) => (
    <a {...props} className="text-accent underline underline-offset-[3px]">
      {children}
    </a>
  ),
  img: ({ alt = '', ...props }: ComponentProps<'img'>) => (
    <img
      {...props}
      alt={alt}
      loading="lazy"
      className="h-auto max-w-full rounded-xl border border-border"
    />
  ),
}
