import type { AuditWhy } from '@repo/contracts'
import type { ReactNode } from 'react'

/** The Athlete a tab is about, and the reason their page was opened for, which each tab's audit line carries too. */
export interface Look {
  readonly athleteId: string
  readonly why: AuditWhy
}

/** One tab of an Athlete's page, in a folder of its own. */
export interface AthleteTab {
  readonly label: string
  /**
   * Called once, when the operator first presses the tab, and never while
   * rendering, since each read writes an audit line: start the read here and
   * hand its promise to the panel, which waits for it with `use`.
   */
  readonly open: (look: Look) => ReactNode
}
