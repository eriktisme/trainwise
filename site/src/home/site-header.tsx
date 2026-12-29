import { articles, entries } from 'virtual:content'

import { ARTICLES, SEASON_LOG, type Section } from '../content/site'
import { JoinLink } from './join-link'
import { Lockup } from './lockup'
import { PhoneMenu } from './phone-menu'
import { COLUMN } from './styles'

// Each once it has something to read.
const SECTIONS = [
  ...(entries.length > 0 ? [SEASON_LOG] : []),
  ...(articles.length > 0 ? [ARTICLES] : []),
]

const RACE_WEEK = {
  name: 'Race week',
  href: '/#race-week',
  about: 'What the app does before a race',
  current: false,
}

const LINK = 'flex min-h-11 items-center no-underline hover:text-accent'

export const SiteHeader = ({
  current,
  invites = true,
}: {
  readonly current?: Section
  /** False on a page for someone who already has the app. */
  readonly invites?: boolean
}) => {
  const links = SECTIONS.map((section) => ({
    name: section.name,
    href: section.path,
    about: section.about,
    current: section === current,
  }))
  const pages = links.map(({ name, href, current: here }) => (
    <a
      key={href}
      href={href}
      aria-current={here ? 'true' : undefined}
      className={`${LINK} ${here ? 'font-semibold text-foreground' : 'text-muted'}`}
    >
      {name}
    </a>
  ))
  return (
    <header id="top" className="max-sm:border-b max-sm:border-border">
      <div
        className={`${COLUMN} flex items-center justify-between gap-2 py-5 max-sm:py-2.5`}
      >
        <a
          href="/"
          aria-label="TrainWise home"
          className="flex min-h-11 shrink-0 items-center"
        >
          {/* Smaller on a phone, and again where the button and the menu leave it little room. */}
          <Lockup
            height={28}
            className="block max-sm:h-6 max-sm:w-auto max-[359px]:h-[18px]!"
          />
        </a>
        <div className="flex items-center gap-6 text-base max-sm:gap-2">
          <nav
            aria-label="Pages"
            className="flex items-center gap-6 max-sm:hidden"
          >
            {current === undefined ? (
              <a href={RACE_WEEK.href} className={`${LINK} text-muted`}>
                {RACE_WEEK.name}
              </a>
            ) : null}
            {pages}
          </nav>
          {invites ? (
            <JoinLink place={current === undefined ? 'hero' : 'foot'} />
          ) : null}
          {links.length === 0 ? null : (
            <PhoneMenu links={[...links, RACE_WEEK]} />
          )}
        </div>
      </div>
      {links.length === 0 ? null : (
        <noscript>
          {/* The menu needs JavaScript, so without it a phone gets the links themselves. */}
          <nav
            aria-label="Pages"
            className={`${COLUMN} flex gap-5 pb-1 text-base sm:hidden`}
          >
            {pages}
          </nav>
        </noscript>
      )}
    </header>
  )
}
