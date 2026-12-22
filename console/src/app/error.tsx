'use client'

import { Button } from '@repo/ui/components/button'

import { TopBar } from './top-bar'

/** Shown when a page or an action could not read. */
const Fault = () => (
  <>
    <TopBar />
    <main className="mx-auto max-w-6xl px-6 py-10">
      <h1 className="text-xl font-semibold">The console could not read this</h1>
      <p className="mt-2 text-sm text-muted">
        Nothing more about an Athlete was read. The fault is in the logs.
      </p>
      <Button
        variant="outline"
        className="mt-6"
        onClick={() => window.location.reload()}
      >
        Try again
      </Button>
    </main>
  </>
)

export default Fault
