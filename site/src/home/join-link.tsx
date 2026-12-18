'use client'

import type { MouseEvent } from 'react'

/*
 * Brings the hero's waitlist form into view and puts the cursor in its email
 * field, at once under Reduce Motion. Without JavaScript it is a plain link to
 * the field.
 */
const toForm = (event: MouseEvent<HTMLAnchorElement>): void => {
  const target =
    document.getElementById('email-hero') ??
    document.getElementById('waitlist-hero')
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
