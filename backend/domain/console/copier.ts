import type { AuditAction, AuditReason } from '@repo/contracts'

import {
  asCopyRole,
  type CopiedTable,
  copied,
  type Copier,
} from '@/domain/db/copier'

import { auditLines } from './tables'

/** What the Data Copy says beside the Audit Lines. */
export const CONSOLE_NOTE =
  'Each time someone at TrainWise opened your account, or did something for you, to help you or to fix a problem. It does not say who.'

const DONE: Readonly<Record<AuditAction, string>> = {
  searched: 'Searched for your account and found it',
  opened_athlete: 'Opened your account',
  opened_audit_tab: 'Looked at who opened your account before',
  opened_delivery_tab:
    'Looked at your activities, your connections and what was sent to them',
  opened_plan_tab: 'Looked at your plan',
  opened_subscription_tab: 'Looked at your subscription',
  opened_timeline_tab: 'Looked at the history of your account',
  opened_health_data: 'Opened your health data for 15 minutes',
  read_health_data: 'Read your health data',
  closed_health_data: 'Closed your health data early',
  asked_for_activities: 'Asked for your activities to be fetched again',
  asked_for_delivery: 'Asked for your week to be sent again',
  asked_for_access: 'Asked for your subscription to be checked again',
  ran_checks_again: 'Checked again whether everything works',
  opened_ticket: 'Opened a question to support linked to your account',
  closed_ticket: 'Closed that question',
  reopened_ticket: 'Opened that question again',
  replied_to_ticket: 'Asked to send a reply to that question',
  emailed_to_connect_again: 'Asked to email you where to connect again',
  asked_to_raise_spend_cap: 'Asked to raise your limit for the Coach',
}

const WHY: Readonly<Record<AuditReason, string>> = {
  answering_ticket: 'To answer an email to support',
  incident: 'To look into a problem',
  athlete_asked_by_email: 'You asked by email',
  checking_fix: 'To check that a problem was fixed',
}

const inWords = (table: CopiedTable): CopiedTable => ({
  ...table,
  page: async (...asked) => {
    const { rows, end } = await table.page(...asked)
    return {
      rows: (rows as readonly (typeof auditLines.$inferSelect)[]).map(
        ({ at, action, reason, ticketNumber }) => ({
          at,
          action: DONE[action],
          reason: WHY[reason],
          ticketNumber,
        })
      ),
      end,
    }
  },
})

/** The Audit Lines about the Athlete, in plain words, without who the operator was. */
export const consoleCopier: Copier = [
  copied(auditLines, { leaveOut: ['id', 'operator', 'erased'] }),
]
  .map(asCopyRole)
  .map(inWords)
