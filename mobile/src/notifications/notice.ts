import { and, eq, inArray, notInArray } from 'drizzle-orm'

import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

import type { Reminder } from './reminder'

/** What a Notification tells of, kept apart so each kind counts its own as told. */
export type NoticeKind =
  | 'proposal'
  | 'question'
  | 'check-in'
  | 'insight'
  | 'weekly-review'
  | 'workout-review'

/** One Notification, and the screen tapping it opens. */
export interface Notice {
  /** The ID of what it tells of, such as the Proposal's. */
  readonly id: string
  readonly title: string
  readonly body: string
  /** The route tapping it opens, such as `/proposal/<id>`. */
  readonly url: string
}

/** Where the app is when an Update ends: in front, closed or in the background, or neither, such as while it opens. */
export type AppPlace = 'front' | 'background' | 'between'

/** `undetermined` only while the phone may still ask; one it may no longer ask counts as denied. */
export type Permission = 'granted' | 'undetermined' | 'denied'

/** What the phone itself does with Notifications. */
export interface Notifier {
  readonly place: () => AppPlace
  readonly permission: () => Promise<Permission>
  /** Asks at most once on this phone, and answers before the person does. */
  readonly ask: () => void
  /** Posts it now, or schedules it for `at`, and answers with the Notification's own identifier. */
  readonly post: (notice: Notice, at: Date | null) => Promise<string>
  /** Takes it away, posted or still scheduled. */
  readonly dismiss: (notificationId: string) => Promise<unknown>
  /** Replaces every daily reminder scheduled on this phone with these. */
  readonly remind: (reminders: readonly Reminder[]) => Promise<void>
  /** Replaces the reminder that the free trial is ending, or takes it away. */
  readonly remindOfTrial: (reminder: Reminder | undefined) => Promise<void>
  /** Cancels everything scheduled on this phone, once the person's database closes. */
  readonly silence: () => Promise<void>
}

/** Whether a kind notifies at all, and until when the Athlete's quiet hours hold it, if they do now. */
export interface NoticeRule {
  readonly notify: boolean
  readonly heldUntil: Date | null
}

const { toldNotices: told } = schema

// Forgets what the phone no longer holds at all, and answers the Notifications posted for it.
const forgetGone = (
  db: PhoneDatabase,
  kind: NoticeKind,
  held: readonly string[]
): string[] =>
  db.transaction((tx) => {
    const gone = and(eq(told.kind, kind), notInArray(told.id, [...held]))
    const posted = tx
      .select({ notificationId: told.notificationId })
      .from(told)
      .where(gone)
      .all()
      .flatMap(({ notificationId }) => notificationId ?? [])
    tx.delete(told).where(gone).run()
    return posted
  })

const freshOf = (
  db: PhoneDatabase,
  kind: NoticeKind,
  waiting: readonly Notice[]
): Notice[] => {
  const known = new Set(
    db
      .select({ id: told.id })
      .from(told)
      .where(
        and(
          eq(told.kind, kind),
          inArray(
            told.id,
            waiting.map(({ id }) => id)
          )
        )
      )
      .all()
      .map(({ id }) => id)
  )
  return waiting.filter(({ id }) => !known.has(id))
}

const record = (
  db: PhoneDatabase,
  kind: NoticeKind,
  id: string,
  notificationId: string | null
) => db.insert(told).values({ kind, id, notificationId }).run()

/** Counts each as told without a Notification of its own, such as an Insight told with the Proposal it suggests, so it never notifies later. */
export const toldWithout = (
  db: PhoneDatabase,
  kind: NoticeKind,
  ids: readonly string[]
): void => {
  for (const id of ids)
    db.insert(told)
      .values({ kind, id, notificationId: null })
      .onConflictDoNothing()
      .run()
}

/**
 * Tells the Athlete of each thing of one kind waiting for them, once.
 * `waiting` is what waits for them; `held` names everything of the kind the
 * phone still holds, answered or not, so an answer that is refused never
 * tells again. With the app closed, a Notification opens it; with the app in
 * front, it already shows, and the first time something waits the phone asks
 * whether TrainWise may notify. Until then, or without that permission,
 * nothing is posted and nothing counts as told, so it can still notify once
 * permission is given; what waits still shows in the app. In quiet hours
 * it is scheduled for when they end, and counts as told; with the kind
 * turned off, it counts as told without a Notification, so turning it back
 * on never brings old ones.
 */
export const tell = async (
  db: PhoneDatabase,
  notifier: Notifier,
  kind: NoticeKind,
  waiting: readonly Notice[],
  held: readonly string[],
  rule: NoticeRule
): Promise<void> => {
  for (const notificationId of forgetGone(db, kind, held))
    await notifier.dismiss(notificationId)
  const place = notifier.place()
  if (place === 'front') {
    for (const { id } of freshOf(db, kind, waiting)) record(db, kind, id, null)
    // Not awaited, so the Update, and a pull to refresh, end while the question is still up.
    if (
      rule.notify &&
      waiting.length > 0 &&
      (await notifier.permission()) === 'undetermined'
    )
      notifier.ask()
    return
  }
  if (place !== 'background') return
  const fresh = freshOf(db, kind, waiting)
  if (!rule.notify) {
    for (const { id } of fresh) record(db, kind, id, null)
    return
  }
  if (fresh.length === 0 || (await notifier.permission()) !== 'granted') return
  for (const notice of fresh)
    record(db, kind, notice.id, await notifier.post(notice, rule.heldUntil))
}
