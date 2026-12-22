'use client'

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@repo/ui/components/tabs'
import { type ReactNode, Suspense, useState } from 'react'

import { TABS } from '.'
import type { Look } from './tab'

/** The Athlete's tabs, none open until the operator presses one, since opening one reads more and writes a line. */
export const AthleteTabs = ({ look }: { readonly look: Look }) => {
  const [opened, setOpened] = useState<Readonly<Record<string, ReactNode>>>({})
  return (
    // Manual, so moving past a tab with the arrow keys reads nothing and writes no line.
    <Tabs
      activationMode="manual"
      className="gap-6"
      onValueChange={(label) => {
        const tab = TABS.find((each) => each.label === label)
        if (tab === undefined || label in opened) return
        const panel = tab.open(look)
        setOpened((before) => ({ ...before, [label]: panel }))
      }}
    >
      <TabsList aria-label="More about this Athlete">
        {TABS.map(({ label }) => (
          <TabsTrigger key={label} value={label} className="px-3">
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      {TABS.map(({ label }) => (
        // Kept while another tab is open, so coming back reads nothing again.
        <TabsContent
          key={label}
          value={label}
          forceMount
          className="data-[state=inactive]:hidden"
        >
          <Suspense
            fallback={
              <p role="status" className="text-muted">
                Reading
              </p>
            }
          >
            {opened[label]}
          </Suspense>
        </TabsContent>
      ))}
    </Tabs>
  )
}
