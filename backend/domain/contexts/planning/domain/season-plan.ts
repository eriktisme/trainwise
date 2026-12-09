import type { PlanInput, SeasonPlan } from '@/domain/engine'
import { canonical } from '@/domain/platform/canonical'
import { dayIn } from '@/domain/platform/time-zone'

import { furthestDate } from './goal-event'

/**
 * One Version of the Athlete's Season Plan, as the Training Engine made it.
 * It never changes: approving it adds an approval, and a later change of
 * plan is a new Version.
 */
export interface SeasonPlanVersion {
  readonly id: string
  /** The Version that was current when this one was drafted, or null when none was. */
  readonly basedOnId: string | null
  readonly engineVersion: string
  /**
   * Everything the engine read, so planSeason(input) under engineVersion
   * gives `plan` again; a Version approving a Proposal made keeps those of
   * the Version it changed, since only the Proposal's changes tell them apart.
   */
  readonly input: PlanInput
  /** The Season Plan, with every reason and trade-off. */
  readonly plan: SeasonPlan
  readonly draftedAt: Date
}

// Each reason is stable, for code; each message is the one sentence the app shows the Athlete.
const REFUSALS = {
  'no availability':
    'Tell TrainWise when you can train before it drafts your plan.',
  'season plan not found': 'That plan could not be found.',
  'season plan moved on':
    'Your plan has changed since this draft was made, so it was not approved. Look at the newest draft instead.',
  'newer draft':
    'There is a newer draft of your plan, made from your latest changes. Approve that one instead.',
  'proposal not found': 'That change to your plan could not be found.',
  'proposal moved on':
    'Your plan has changed since this change was proposed, so it was not made.',
  'proposal declined': 'You declined this change, so it was not made.',
  'proposal approved': 'This change is already in your plan.',
  'proposal too late':
    'This change was for today or a day already past, so it was not made.',
  'workout not found': 'That Workout is no longer in your plan.',
  'option not offered':
    'That change no longer fits your plan, so it was not proposed.',
  'threshold proposal not found':
    'Newer training has replaced this Threshold, or no longer shows it, so nothing was answered. Look at the newest one instead.',
  'threshold proposal approved': 'You already approved this Threshold.',
  'threshold proposal declined': 'You already declined this Threshold.',
} as const

export type SeasonPlanRefusal = keyof typeof REFUSALS

// The same shape as the sync context's CommandOutcome, so a use case answers a Command as it is.
export type SeasonPlanAnswer =
  | { readonly status: 'accepted' }
  | {
      readonly status: 'refused'
      readonly reason: SeasonPlanRefusal
      readonly message: string
    }

export const ACCEPTED: SeasonPlanAnswer = { status: 'accepted' }

export const refused = (reason: SeasonPlanRefusal): SeasonPlanAnswer => ({
  status: 'refused',
  reason,
  message: REFUSALS[reason],
})

/**
 * Why a Draft cannot become the current Season Plan, or null when it can.
 * A Draft is stale once another Version was approved after it was drafted,
 * or once a newer Draft holds later changes.
 */
export const whyNotApprovable = (
  draft: SeasonPlanVersion,
  currentId: string | null,
  newestId: string
): SeasonPlanRefusal | null => {
  if (draft.basedOnId !== currentId) return 'season plan moved on'
  if (newestId !== draft.id) return 'newer draft'
  return null
}

/** Whether a new Draft would only repeat this Version: the same engine, from the same input. */
export const wouldRepeat = (
  version: SeasonPlanVersion,
  engineVersion: string,
  input: PlanInput
): boolean =>
  version.engineVersion === engineVersion &&
  canonical(version.input) === canonical(input)

const DAY_MS = 24 * 60 * 60 * 1000
// Every time zone is within 12 hours behind and 14 hours ahead of UTC.
const BEHIND_MS = 12 * 60 * 60 * 1000
const AHEAD_MS = 14 * 60 * 60 * 1000

/**
 * The first day a Draft plans, from the phone's today: never before it is
 * today anywhere, since a Draft made offline days ago must not plan the
 * past, and never after.
 */
export const firstDayOf = (phoneToday: string, now: Date): string => {
  const earliest = new Date(now.getTime() - BEHIND_MS)
    .toISOString()
    .slice(0, 10)
  const latest = new Date(now.getTime() + AHEAD_MS).toISOString().slice(0, 10)
  // ISO calendar dates order as text.
  if (phoneToday < earliest) return earliest
  if (phoneToday > latest) return latest
  return phoneToday
}

const utcToday = (now: Date): string => now.toISOString().slice(0, 10)

/*
 * The first day of a Draft made after a change, which no phone names. The
 * newest Version's first day was the Athlete's own today, so it is kept
 * while it is still today somewhere; TrainWise does not know their time zone
 * otherwise, so an older one gives way to today in UTC.
 */
export const redraftFirstDay = (
  newest: SeasonPlanVersion | null,
  now: Date
): string =>
  newest !== null &&
  firstDayOf(newest.input.startsOn, now) === newest.input.startsOn
    ? newest.input.startsOn
    : utcToday(now)

/** The days of Activities a Draft reads before its first day: the engine's four Weeks before the first day's Week. */
export const RECENT_DAYS = 35

export const daysBefore = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) - days * DAY_MS)
    .toISOString()
    .slice(0, 10)

/** The Athlete's today in their time zone, or with none, the day it is furthest east, so no change reaches a day begun anywhere. */
export const todayFor = (now: Date, timeZone: string | null): string =>
  timeZone === null
    ? new Date(now.getTime() + AHEAD_MS).toISOString().slice(0, 10)
    : dayIn(now, timeZone)

/**
 * The input without a Goal Event the API would refuse now as too far ahead,
 * such as one an older API stored, so no Draft reaches past two years.
 */
export const withinReach = (input: PlanInput, now: Date): PlanInput => {
  const furthest = furthestDate(now, now)
  // ISO calendar dates order as text.
  return {
    ...input,
    goalEvents: input.goalEvents.filter((event) => event.date <= furthest),
  }
}
