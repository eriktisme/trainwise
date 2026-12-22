'use client'

import { Button } from '@repo/ui/components/button'
import { Input } from '@repo/ui/components/input'
import { startTransition, useActionState } from 'react'

import { ReasonPicker } from '../audit/reason-picker'
import { search, type SearchAnswer } from './actions'
import { SearchResult } from './search-result'

interface Searched {
  readonly answer: SearchAnswer | { readonly outcome: 'failed' }
}

/** The top bar's search. Focus in the field opens the panel that asks why and shows the answer; leaving it or Escape closes it. */
export const FindAthlete = () => {
  const [searched, find, finding] = useActionState(
    async (_before: Searched | null, form: FormData): Promise<Searched> => ({
      answer: await search(form).catch(() => ({ outcome: 'failed' as const })),
    }),
    null
  )
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape is pressed in the fields inside it.
    <form
      role="search"
      // A form sent before the page is ready still puts the email in a body, never in the URL.
      method="post"
      // Focusable, so a click between the fields keeps the panel open.
      tabIndex={-1}
      className="group relative ml-auto outline-none"
      onSubmit={(event) => {
        event.preventDefault()
        if (finding) return
        const form = new FormData(event.currentTarget)
        startTransition(() => find(form))
      }}
      onKeyDown={(event) => {
        if (
          event.key === 'Escape' &&
          document.activeElement instanceof HTMLElement
        )
          document.activeElement.blur()
      }}
    >
      <Input
        type="search"
        name="query"
        required
        maxLength={320}
        autoComplete="off"
        spellCheck={false}
        placeholder="Email, Athlete id or ticket"
        aria-label="Find an Athlete by email, Athlete id or ticket"
        className="w-72"
      />
      <div className="absolute top-full right-0 z-10 mt-2 hidden w-112 rounded-xl border border-border bg-background p-4 text-sm shadow-lg group-focus-within:block">
        <ReasonPicker />
        <Button type="submit" aria-disabled={finding} className="mt-4">
          {finding ? 'Searching' : 'Search'}
        </Button>
        <div
          role="status"
          className="mt-4 border-t border-border pt-4 empty:hidden"
        >
          {searched !== null && !finding && <SearchResult {...searched} />}
        </div>
      </div>
    </form>
  )
}
