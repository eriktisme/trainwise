import { and, eq, notInArray } from 'drizzle-orm'

import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

/** What a Notification tells of, kept apart so each kind counts its own as told. */
export type NoticeKind = 'proposal'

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
  readonly ask: () => Promise<unknown>
  readonly post: (notice: Notice) => Promise<unknown>
}

// Records what waits and was not told of yet as told, forgetting what no longer waits.
const takeFresh = (
  db: PhoneDatabase,
  kind: NoticeKind,
  waiting: readonly Notice[]
): Notice[] =>
  db.transaction((tx) => {
    const { toldNotices: told } = schema
    tx.delete(told)
      .where(
        and(
          eq(told.kind, kind),
          notInArray(
            told.id,
            waiting.map(({ id }) => id)
          )
        )
      )
      .run()
    const known = new Set(
      tx
        .select({ id: told.id })
        .from(told)
        .where(eq(told.kind, kind))
        .all()
        .map(({ id }) => id)
    )
    const fresh = waiting.filter(({ id }) => !known.has(id))
    for (const { id } of fresh) tx.insert(told).values({ kind, id }).run()
    return fresh
  })

/**
 * Tells the Athlete of each thing of one kind waiting for them, once. With
 * the app closed, a Notification opens it; with the app in front, it already
 * shows, and the first time something waits the phone asks whether
 * TrainWise may notify. Without that permission nothing is posted, and
 * what waits still shows in the app.
 */
export const tell = async (
  db: PhoneDatabase,
  notifier: Notifier,
  kind: NoticeKind,
  waiting: readonly Notice[]
): Promise<void> => {
  const fresh = takeFresh(db, kind, waiting)
  const place = notifier.place()
  if (place === 'front') {
    if (waiting.length > 0 && (await notifier.permission()) === 'undetermined')
      await notifier.ask()
    return
  }
  if (place !== 'background' || fresh.length === 0) return
  if ((await notifier.permission()) !== 'granted') return
  for (const notice of fresh) await notifier.post(notice)
}
