'use client'

import type { AuditTab, AuditWhy, ConsoleAthlete } from '@repo/contracts'
import { Badge } from '@repo/ui/components/badge'
import { Button } from '@repo/ui/components/button'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@repo/ui/components/tabs'
import { startTransition, useActionState } from 'react'

import { AuditTable } from '../../../audit/audit-table'
import { ReasonPicker } from '../../../audit/reason-picker'
import { formatDay } from '../../../audit/time'
import { REASON_WORDS } from '../../../audit/words'
import { openAthlete, openAuditTab } from './actions'

/** One Athlete, shown only once the operator says why. */
export const Athlete = ({ id }: { readonly id: string }) => {
  const [opened, open, opening] = useActionState(
    openAthlete.bind(null, id),
    null
  )
  if (opened?.status === 'opened')
    return <Opened athlete={opened.athlete} why={opened.why} />
  return (
    <>
      <h1 className="text-xl font-semibold">Open an Athlete</h1>
      <p className="mt-2 font-mono text-sm text-muted">{id}</p>
      <form action={open} className="mt-6 flex flex-col items-start gap-6">
        <ReasonPicker />
        <Button type="submit" disabled={opening}>
          {opening ? 'Opening' : 'Open'}
        </Button>
        <p role="status" className="text-sm empty:hidden">
          {opened?.status === 'not found' && 'No Athlete has this id.'}
          {opened?.status === 'no reason' && 'Choose a reason first.'}
        </p>
      </form>
    </>
  )
}

const Opened = ({
  athlete,
  why,
}: {
  readonly athlete: ConsoleAthlete
  readonly why: AuditWhy
}) => {
  const [audit, readAudit, reading] = useActionState(
    (shown: AuditTab | null) => openAuditTab(athlete.id, why, shown),
    null
  )
  const read = () => startTransition(readAudit)
  return (
    <>
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-semibold">Athlete</h1>
        {athlete.synthetic && <Badge variant="secondary">Synthetic</Badge>}
      </div>
      <p className="mt-2 text-sm text-muted">
        Opened for: {REASON_WORDS[why.reason]}
        {why.ticketNumber !== undefined && `, ticket ${why.ticketNumber}`}
      </p>
      {/* Manual, so moving past a tab with the arrow keys reads nothing and writes no line. */}
      <Tabs
        defaultValue="account"
        activationMode="manual"
        className="mt-6 gap-6"
        onValueChange={(tab) => {
          if (tab === 'audit' && audit === null && !reading) read()
        }}
      >
        <TabsList>
          <TabsTrigger value="account" className="px-3">
            Account
          </TabsTrigger>
          <TabsTrigger value="audit" className="px-3">
            Audit
          </TabsTrigger>
        </TabsList>
        <TabsContent value="account">
          <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-8 gap-y-3">
            <dt className="text-muted">Athlete id</dt>
            <dd className="font-mono">{athlete.id}</dd>
            <dt className="text-muted">Signed up</dt>
            <dd>{formatDay(athlete.signedUpAt)}</dd>
          </dl>
        </TabsContent>
        <TabsContent value="audit" aria-busy={reading}>
          {audit === null ? (
            <p role="status" className="text-muted">
              {reading
                ? 'Reading the audit log'
                : 'This Athlete no longer exists.'}
            </p>
          ) : (
            <AuditTable lines={audit.lines} />
          )}
          {audit !== null && audit.older !== null && (
            <Button
              variant="outline"
              className="mt-6"
              disabled={reading}
              onClick={read}
            >
              Older lines
            </Button>
          )}
        </TabsContent>
      </Tabs>
    </>
  )
}
