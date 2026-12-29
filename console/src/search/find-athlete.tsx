'use client'

import { Button } from '@repo/ui/components/button'
import { Input } from '@repo/ui/components/input'
import { startTransition, useActionState, useRef, useState } from 'react'

import { ReasonPicker } from '../audit/reason-picker'
import { search, type SearchAnswer } from './actions'
import { SearchResult } from './search-result'

interface Searched {
  readonly asked: FormData
  readonly answer: SearchAnswer | { readonly outcome: 'failed' }
}

/** Everything the form asks, to tell whether an answer is still to what stands in it. */
const questionOf = (form: FormData) => JSON.stringify([...form])

/** The top bar's search. Focus in the field opens the panel that asks why and shows the answer; leaving it or Escape closes it. */
export const FindAthlete = () => {
  const [question, setQuestion] = useState('')
  // A ref, since a second submit can come before React renders the first.
  const asking = useRef<string>(undefined)
  const [searched, find, finding] = useActionState(
    async (_before: Searched | null, form: FormData): Promise<Searched> => {
      const answer = await search(form).catch(() => ({
        outcome: 'failed' as const,
      }))
      if (asking.current === questionOf(form)) asking.current = undefined
      return { asked: form, answer }
    },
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
      // Below this width the bar has no room for it, so it takes a row of its own.
      className="group relative ml-auto outline-none max-[56rem]:order-last max-[56rem]:w-full"
      onSubmit={(event) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const asks = questionOf(form)
        if (asking.current === asks) return
        asking.current = asks
        setQuestion(asks)
        startTransition(() => find(form))
      }}
      onChange={(event) =>
        setQuestion(questionOf(new FormData(event.currentTarget)))
      }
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
        className="w-72 max-[56rem]:w-full"
      />
      <div className="absolute top-full right-0 z-10 mt-2 hidden w-112 max-w-[calc(100vw-3rem)] rounded-xl border border-border bg-background p-4 text-sm shadow-lg group-focus-within:block">
        <ReasonPicker />
        <Button type="submit" aria-disabled={finding} className="mt-4">
          {finding ? 'Searching' : 'Search'}
        </Button>
        <div
          role="status"
          className="mt-4 border-t border-border pt-4 empty:hidden"
        >
          {/* Only beside the query and reason it answers, so nobody opens the person searched for before, or for a reason no longer shown. */}
          {searched !== null &&
            !finding &&
            questionOf(searched.asked) === question && (
              <SearchResult answer={searched.answer} asked={searched.asked} />
            )}
        </div>
      </div>
    </form>
  )
}
