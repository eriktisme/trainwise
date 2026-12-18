import { JoinLink } from './join-link'
import { Lockup } from './lockup'
import { COLUMN } from './styles'

export const SiteHeader = () => (
  <header
    id="top"
    className={`${COLUMN} flex items-center justify-between gap-4 py-5`}
  >
    <a
      href="/"
      aria-label="TrainWise home"
      className="flex min-h-11 shrink-0 items-center"
    >
      <Lockup height={28} />
    </a>
    <nav className="flex items-center gap-6 text-base">
      <a
        href="/#race-week"
        className="flex min-h-11 items-center text-muted no-underline hover:text-accent max-sm:hidden"
      >
        Race week
      </a>
      <JoinLink />
    </nav>
  </header>
)
