'use client'

import type { MouseEvent } from 'react'

import type { Place } from '../waitlist/place'

const toForm = (event: MouseEvent<HTMLAnchorElement>, place: Place): void => {
  const target =
    document.getElementById(`email-${place}`) ??
    document.getElementById(`waitlist-${place}`)
  if (target === null) return
  event.preventDefault()
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  target.scrollIntoView({
    block: 'center',
    behavior: still ? 'instant' : 'smooth',
  })
  target.focus({ preventScroll: true })
}

/** To the home page's first form, or to the page's own when it has one at its foot. */
export const JoinLink = ({ place }: { readonly place: Place }) => (
  <a
    href={place === 'hero' ? '/#email-hero' : '#email-foot'}
    onClick={(event) => toForm(event, place)}
    // The open phone menu turns off taps outside it, and this stays in view above it.
    className="pointer-events-auto flex min-h-11 items-center font-semibold whitespace-nowrap text-accent no-underline max-sm:min-h-10 max-sm:rounded-md max-sm:bg-accent max-sm:px-3 max-sm:text-md max-sm:text-accent-foreground"
  >
    Join the beta
  </a>
)
