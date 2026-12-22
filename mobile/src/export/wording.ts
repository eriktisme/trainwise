import type { ExportToken } from '@repo/contracts'

import { formatDate } from '@/format/format'

const twoDigits = (n: number): string => String(n).padStart(2, '0')

/** The file's name, dated by the phone's own day, such as `trainwise-export-2026-12-22.json`. */
export const exportFileName = (today: Date): string =>
  `trainwise-export-${today.getFullYear()}-${twoDigits(today.getMonth() + 1)}-${twoDigits(today.getDate())}.json`

/** Whether the token still opens the Export at `now`, and the line that says until when. */
export const tokenLine = (
  token: ExportToken,
  now: Date
): { readonly current: boolean; readonly line: string } => {
  const expires = new Date(token.expiresAt)
  return expires > now
    ? { current: true, line: `Works until ${formatDate(expires)}` }
    : { current: false, line: `Stopped working on ${formatDate(expires)}` }
}
