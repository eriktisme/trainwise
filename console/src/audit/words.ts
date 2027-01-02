import type { AuditAction, AuditReason, AuditWhy } from '@repo/contracts'

export const REASON_WORDS: Readonly<Record<AuditReason, string>> = {
  answering_ticket: 'Answering a ticket',
  incident: 'Incident',
  athlete_asked_by_email: 'Athlete asked by email',
  checking_fix: 'Checking a fix',
}

/** The reason a page was opened for, with its ticket, as its header and its actions both say it. */
export const whyWords = ({ reason, ticketNumber }: AuditWhy): string =>
  `${REASON_WORDS[reason]}${ticketNumber === undefined ? '' : `, ticket ${ticketNumber}`}`

export const ACTION_WORDS: Readonly<Record<AuditAction, string>> = {
  searched: 'Searched',
  opened_athlete: 'Opened the Athlete',
  opened_audit_tab: 'Opened the Audit tab',
  opened_delivery_tab: 'Opened the Activities and Delivery tab',
  opened_plan_tab: 'Opened the Season Plan tab',
  opened_subscription_tab: 'Opened the Subscription tab',
  opened_timeline_tab: 'Opened the Timeline tab',
  opened_health_data: 'Opened health data for 15 minutes',
  read_health_data: 'Read health data',
  closed_health_data: 'Closed health data early',
  asked_for_activities: 'Asked to sync Activities again',
  asked_for_delivery: 'Asked to deliver the Week again',
  asked_for_access: 'Asked to fetch the subscription again',
  ran_checks_again: 'Ran the checks again',
  opened_ticket: 'Opened the ticket',
  closed_ticket: 'Closed the ticket',
  reopened_ticket: 'Opened the ticket again',
  replied_to_ticket: 'Asked to send a reply to the ticket',
  emailed_to_connect_again: 'Asked to email them where to connect again',
  asked_to_raise_spend_cap: 'Asked to raise the Spend Cap',
}
