import { articles, entries } from 'virtual:content'

import { ARTICLES, SEASON_LOG, type Section } from '../content/site'
import { JoinLink } from './join-link'
import { Lockup } from './lockup'
import { COLUMN } from './styles'

// Each once it has something to read.
const SECTIONS = [
  ...(entries.length > 0 ? [SEASON_LOG] : []),
  ...(articles.length > 0 ? [ARTICLES] : []),
]

const LINK = 'flex min-h-11 items-center no-underline hover:text-accent'

export const SiteHeader = ({ current }: { readonly current?: Section }) => (
  <header
    id="top"
    className={`${COLUMN} flex flex-wrap items-center justify-between gap-x-4 py-5`}
  >
    <a
      href="/"
      aria-label="TrainWise home"
      className="flex min-h-11 shrink-0 items-center"
    >
      <Lockup height={28} />
    </a>
    <nav className="flex flex-wrap items-center gap-x-6 text-base max-sm:gap-x-5">
      {current === undefined ? (
        <a href="/#race-week" className={`${LINK} text-muted max-sm:hidden`}>
          Race week
        </a>
      ) : null}
      {SECTIONS.map((section) => (
        <a
          key={section.path}
          href={section.path}
          aria-current={section === current ? 'true' : undefined}
          className={`${LINK} ${section === current ? 'font-semibold text-foreground' : 'text-muted'}`}
        >
          {section.name}
        </a>
      ))}
      <JoinLink place={current === undefined ? 'hero' : 'foot'} />
    </nav>
  </header>
)
