'use client'

import type { MouseEvent } from 'react'

const toForm = (event: MouseEvent<HTMLAnchorElement>): void => {
  const target =
    document.getElementById('email-hero') ??
    document.getElementById('waitlist-hero') ??
    // An article's or the season log's own form, at its foot.
    document.getElementById('email-foot') ??
    document.getElementById('waitlist-foot')
  if (target === null) return
  event.preventDefault()
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  target.scrollIntoView({
    block: 'center',
    behavior: still ? 'instant' : 'smooth',
  })
  target.focus({ preventScroll: true })
}

export const JoinLink = () => (
  <a
    href="/#email-hero"
    onClick={toForm}
    className="flex min-h-11 items-center font-semibold text-accent no-underline"
  >
    Join the beta
  </a>
)
