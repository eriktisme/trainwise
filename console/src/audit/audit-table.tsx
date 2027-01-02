import type { AuditLine } from '@repo/contracts'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@repo/ui/components/table'

import { formatTime } from './time'
import { ACTION_WORDS, REASON_WORDS } from './words'

const AthleteOf = ({ line }: { readonly line: AuditLine }) => {
  if (line.athleteId === null)
    return (
      <span className="text-muted">
        {line.action === 'searched' ? 'No one found' : 'None'}
      </span>
    )
  if (line.erased)
    return (
      <span className="text-muted">
        Erased Athlete{' '}
        <span className="font-mono text-xs">{line.athleteId.slice(0, 4)}</span>
      </span>
    )
  return (
    <a
      href={`/athletes/${line.athleteId}`}
      className="font-mono text-xs text-primary underline-offset-4 hover:underline"
    >
      {line.athleteId}
    </a>
  )
}

/** Audit lines, newest first; `everyone` names each line's Athlete, which the Audit tab of one Athlete leaves out. */
export const AuditTable = ({
  lines,
  everyone = false,
}: {
  readonly lines: readonly AuditLine[]
  readonly everyone?: boolean
}) => (
  <Table>
    <TableHeader>
      <TableRow>
        <TableHead>Time (UTC)</TableHead>
        <TableHead>Operator</TableHead>
        <TableHead>Action</TableHead>
        {everyone && <TableHead>Athlete</TableHead>}
        <TableHead>Reason</TableHead>
        <TableHead className="text-right">Ticket</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      {lines.map((line) => (
        <TableRow key={line.id}>
          <TableCell>
            <time dateTime={line.at}>{formatTime(line.at)}</time>
          </TableCell>
          <TableCell>{line.operator}</TableCell>
          <TableCell>{ACTION_WORDS[line.action]}</TableCell>
          {everyone && (
            <TableCell>
              <AthleteOf line={line} />
            </TableCell>
          )}
          <TableCell>{REASON_WORDS[line.reason]}</TableCell>
          <TableCell className="text-right">
            {line.ticketNumber === null ? (
              <span className="text-muted">None</span>
            ) : (
              <a
                href={`/tickets/${line.ticketNumber}`}
                className="text-primary underline-offset-4 hover:underline"
              >
                {line.ticketNumber}
              </a>
            )}
          </TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
)
