import type { AuditAction, AuditReason } from '@repo/contracts'

export const REASON_WORDS: Readonly<Record<AuditReason, string>> = {
  answering_ticket: 'Answering a ticket',
  incident: 'Incident',
  athlete_asked_by_email: 'Athlete asked by email',
  checking_fix: 'Checking a fix',
}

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
}
