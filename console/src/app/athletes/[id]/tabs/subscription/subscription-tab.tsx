'use client'

import type { SubscriptionTab } from '@repo/contracts'
import { Badge } from '@repo/ui/components/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@repo/ui/components/table'
import { use } from 'react'

import { spendWords } from '../../checks/words'
import { Section } from '../section'
import type { AthleteTab } from '../tab'
import { readSubscriptionTab } from './actions'
import {
  accessWords,
  disagreement,
  hasSubscription,
  leewayWords,
  notCompared,
  nothingStored,
  orNone,
  readWords,
  ROWS,
} from './words'

const Access = ({ tab }: { readonly tab: SubscriptionTab }) => (
  <Section id="subscription-access" title="Access">
    <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-8 gap-y-2">
      <dt className="text-muted">Can use TrainWise</dt>
      <dd>{accessWords(tab.access)}</dd>
      <dt className="text-muted">Had a free trial</dt>
      <dd>{tab.hadTrial ? 'Yes' : 'None that TrainWise knows of'}</dd>
    </dl>
  </Section>
)

const Comparison = ({
  tab: { stored, revenueCat },
}: {
  readonly tab: SubscriptionTab
}) => {
  const now = revenueCat.outcome === 'read' ? revenueCat : null
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-1/4">
            <span className="sr-only">What</span>
          </TableHead>
          <TableHead className="w-3/8">Stored by TrainWise</TableHead>
          {now !== null && (
            <TableHead>
              <span className="inline-flex items-center gap-2">
                RevenueCat now
                {now.sandbox && (
                  <Badge variant="outline">Sandbox purchase</Badge>
                )}
              </span>
            </TableHead>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {ROWS.map(({ label, shows, say }) => (
          <TableRow key={label}>
            <TableHead scope="row">{label}</TableHead>
            <TableCell>{say(orNone(stored))}</TableCell>
            {now !== null && (
              <TableCell>
                <span className="inline-flex items-center gap-2">
                  {say(now.entitlement)}
                  {shows.some((each) => now.differences.includes(each)) && (
                    <Badge variant="destructive">Differs</Badge>
                  )}
                </span>
              </TableCell>
            )}
          </TableRow>
        ))}
        <TableRow>
          <TableHead scope="row">Read (UTC)</TableHead>
          <TableCell>{readWords(stored)}</TableCell>
          {now !== null && <TableCell>Just now</TableCell>}
        </TableRow>
      </TableBody>
    </Table>
  )
}

const Subscription = ({ tab }: { readonly tab: SubscriptionTab }) => {
  const { stored, revenueCat, renewalDue } = tab
  const warning = disagreement(revenueCat)
  const shown =
    hasSubscription(stored) ||
    (revenueCat.outcome === 'read' && hasSubscription(revenueCat.entitlement))
  const isUnknown = !shown && revenueCat.outcome === 'customer not found'
  const silence = isUnknown ? null : notCompared(revenueCat)
  return (
    <Section id="subscription-compared" title="Subscription">
      <div className="flex flex-col gap-4">
        {warning !== null && (
          <div
            role="alert"
            className="max-w-2xl rounded-xl border border-destructive p-4"
          >
            <p className="font-medium text-pretty">{warning}</p>
            <p className="mt-1 text-pretty text-muted">
              A change made just now may still be on its way, so open the
              Athlete again in a few minutes.
            </p>
          </div>
        )}
        {silence !== null && <p className="max-w-2xl text-pretty">{silence}</p>}
        {renewalDue && stored !== null && (
          <p className="max-w-2xl text-pretty">{leewayWords(stored)}</p>
        )}
        {shown ? (
          <>
            <Comparison tab={tab} />
            <p className="max-w-2xl text-pretty text-muted">
              RevenueCat does not tell TrainWise which offer a subscription was
              bought with.
            </p>
          </>
        ) : (
          <p className="text-muted">{nothingStored(revenueCat)}</p>
        )}
      </div>
    </Section>
  )
}

const SubscriptionPanel = ({
  read,
}: {
  readonly read: Promise<SubscriptionTab | null>
}) => {
  const tab = use(read)
  if (tab === null)
    return <p className="text-muted">This Athlete no longer exists.</p>
  return (
    <div className="flex flex-col gap-10 text-sm">
      <Access tab={tab} />
      <Subscription tab={tab} />
      <Section id="subscription-spend" title="Spend on the model">
        <p>{spendWords(tab.spend)}</p>
      </Section>
    </div>
  )
}

/** What the Athlete pays for, as TrainWise stored it and as RevenueCat says now, and what they cost. */
export const subscriptionTab: AthleteTab = {
  label: 'Subscription',
  open: (look) => <SubscriptionPanel read={readSubscriptionTab(look)} />,
}
