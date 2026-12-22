'use client'

import type { AuditTab } from '@repo/contracts'
import { Button } from '@repo/ui/components/button'
import { startTransition, use, useActionState } from 'react'

import { AuditTable } from '../../../../../audit/audit-table'
import type { AthleteTab, Look } from '../tab'
import { readAuditTab } from './actions'

const AuditPanel = ({
  look,
  first,
}: {
  readonly look: Look
  readonly first: Promise<AuditTab | null>
}) => {
  const [shown, readOlder, reading] = useActionState(
    async (before: AuditTab | null): Promise<AuditTab | null> => {
      if (before === null || before.older === null) return before
      const page = await readAuditTab(look, before.older)
      return page === null
        ? null
        : { lines: [...before.lines, ...page.lines], older: page.older }
    },
    use(first)
  )
  if (shown === null)
    return <p className="text-muted">This Athlete no longer exists.</p>
  return (
    <>
      <AuditTable lines={shown.lines} />
      {shown.older !== null && (
        <Button
          variant="outline"
          className="mt-6"
          disabled={reading}
          onClick={() => startTransition(readOlder)}
        >
          Older lines
        </Button>
      )}
    </>
  )
}

/** Every line about this Athlete, newest first. */
export const auditTab: AthleteTab = {
  label: 'Audit',
  open: (look) => <AuditPanel look={look} first={readAuditTab(look)} />,
}
