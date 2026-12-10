import * as Notifications from 'expo-notifications'
import Storage from 'expo-sqlite/kv-store'
import { type Href, router } from 'expo-router'
import * as Sentry from '@sentry/react-native'
import { AppState, Platform } from 'react-native'

import type { AppPlace, Notifier, Permission } from './notice'
import type { Reminder } from './reminder'

// Android shows each channel by name in the app's notification settings.
const CHANNEL = 'proposals'
const REMINDERS = 'reminders'

const ready = async (): Promise<void> => {
  if (Platform.OS !== 'android') return
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Proposals',
    importance: Notifications.AndroidImportance.DEFAULT,
  })
  await Notifications.setNotificationChannelAsync(REMINDERS, {
    name: 'Daily reminder',
    importance: Notifications.AndroidImportance.DEFAULT,
  })
}

// Marks a scheduled daily reminder, so replacing them leaves every other Notification alone.
const REMINDER = 'reminder'

const replaceReminders = async (
  reminders: readonly Reminder[]
): Promise<void> => {
  await ready()
  for (const scheduled of await Notifications.getAllScheduledNotificationsAsync())
    if (scheduled.content.data?.kind === REMINDER)
      await Notifications.cancelScheduledNotificationAsync(scheduled.identifier)
  for (const { at, title, body } of reminders)
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data: { url: '/', kind: REMINDER },
        sound: false,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: at,
        channelId: REMINDERS,
      },
    })
}

// One replacement at a time, so two Updates close together never schedule a reminder twice.
let replacing: Promise<void> = Promise.resolve()

const placeOf = (state: string | null | undefined): AppPlace =>
  state === 'active'
    ? 'front'
    : state === 'background'
      ? 'background'
      : 'between'

// Outside every person's own file, since the phone, not the person, gives the permission.
const ASKED = 'asked to notify'

// Android lets an app ask again after a first no; TrainWise asks once, on every phone. Unanswered, as while the question is up, is not a no.
const permissionOf = ({
  granted,
  status,
  canAskAgain,
}: Notifications.NotificationPermissionsStatus): Permission =>
  granted
    ? 'granted'
    : status === Notifications.PermissionStatus.UNDETERMINED ||
        (canAskAgain && Storage.getItemSync(ASKED) === null)
      ? 'undetermined'
      : 'denied'

// A quiet Notification: no sound and no badge, so it is never asked for.
export const NOTIFIER: Notifier = {
  place: () => placeOf(AppState.currentState),
  permission: async () =>
    permissionOf(await Notifications.getPermissionsAsync()),
  ask: () => {
    // Marked before asking, so two Updates close together ask once.
    if (Storage.getItemSync(ASKED) !== null) return
    Storage.setItemSync(ASKED, new Date().toISOString())
    ready()
      .then(() =>
        Notifications.requestPermissionsAsync({
          ios: { allowAlert: true, allowBadge: false, allowSound: false },
        })
      )
      .catch((error: unknown) => Sentry.captureException(error))
  },
  post: async ({ title, body, url }, at) => {
    await ready()
    return Notifications.scheduleNotificationAsync({
      content: { title, body, data: { url }, sound: false },
      trigger:
        at !== null
          ? {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: at,
              channelId: CHANNEL,
            }
          : Platform.OS === 'android'
            ? { channelId: CHANNEL }
            : null,
    })
  },
  dismiss: async (notificationId) => {
    await Notifications.cancelScheduledNotificationAsync(notificationId)
    await Notifications.dismissNotificationAsync(notificationId)
  },
  remind: (reminders) => {
    replacing = replacing
      .catch(() => {})
      .then(() => replaceReminders(reminders))
    return replacing
  },
  silence: () => {
    replacing = replacing
      .catch(() => {})
      .then(() => Notifications.cancelAllScheduledNotificationsAsync())
    return replacing
  },
}

// One that arrives while the app is in front shows as it would with the app closed, quietly.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
})

// Only `tell` and the daily reminder post here, always with one of the app's own routes, such as `/proposal/<id>`.
const isRoute = (url: unknown): url is Href =>
  typeof url === 'string' && url.startsWith('/')

const open = (response: Notifications.NotificationResponse): void => {
  Notifications.clearLastNotificationResponse()
  const url: unknown = response.notification.request.content.data?.url
  if (
    response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER &&
    isRoute(url)
  )
    router.push(url)
}

/**
 * Opens the Proposal behind a tapped Notification: the one that opened the
 * app, and each tapped while it runs. A ref callback on a view of the
 * signed-in app, so it opens only once there is a screen to open it over.
 */
export const openTappedNotifications = (node: unknown): (() => void) | void => {
  if (node === null) return
  const last = Notifications.getLastNotificationResponse()
  if (last !== null) open(last)
  const subscription =
    Notifications.addNotificationResponseReceivedListener(open)
  return () => subscription.remove()
}
