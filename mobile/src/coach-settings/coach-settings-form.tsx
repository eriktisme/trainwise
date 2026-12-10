import type { CoachSettings } from '@repo/contracts'
import * as Sentry from '@sentry/react-native'
import { and, eq } from 'drizzle-orm'
import { type ReactNode, startTransition, useActionState } from 'react'
import { Linking, View } from 'react-native'

import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { outbox, updateState } from '@/db/schema'
import {
  COACH_SETTINGS_TABLES,
  notifies,
  readCoachSettings,
} from '@/notifications/coach-settings'
import { NOTIFIER } from '@/notifications/notifier'
import { useNotifyPermission } from '@/notifications/permission'
import { scheduleReminders } from '@/notifications/reminder'
import { saveChange } from '@/outbox/send'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { useSavedConfirmation } from '@/ui/saved'
import { SwitchRow } from '@/ui/switch-row'
import { Text } from '@/ui/text'
import { TimeRow } from '@/ui/time-row'

type Section = 'notifications' | 'quiet' | 'alone'

type TimeField = 'reminderAt' | 'quietFrom' | 'quietUntil'

// Offline with a change not yet sent, so the Athlete knows their other phones have yet to follow.
const readUnsent = (db: Database): boolean =>
  db.select().from(updateState).get()?.failure === 'offline' &&
  db
    .select({ id: outbox.id })
    .from(outbox)
    .where(
      and(eq(outbox.name, 'setCoachSettings'), eq(outbox.status, 'waiting'))
    )
    .get() !== undefined

const UNSENT_TABLES = [updateState, outbox]

const chose = <T,>(_: T, next: T) => next

function Notice({
  icon,
  title,
  body,
  action,
  testID,
}: {
  readonly icon: 'bell-off' | 'offline'
  readonly title: string
  readonly body: string
  readonly action?: { readonly label: string; readonly onPress: () => unknown }
  readonly testID: string
}) {
  return (
    <View
      testID={testID}
      className="gap-3 rounded-lg bg-caution-soft px-3.5 py-3"
    >
      <View className="flex-row items-start gap-2.5">
        <Icon
          name={icon}
          className="mt-0.5 size-4.5"
          colorClassName="accent-caution"
        />
        <View className="flex-1 gap-0.5">
          <Text className="font-semibold">{title}</Text>
          <Text variant="caption" tone="foreground">
            {body}
          </Text>
        </View>
      </View>
      {action === undefined ? null : (
        <View className="self-start">
          <Button
            variant="outline"
            label={action.label}
            onPress={action.onPress}
          />
        </View>
      )}
    </View>
  )
}

function SectionOf({
  title,
  mark,
  children,
  note,
}: {
  readonly title: string
  readonly mark: ReactNode
  readonly children: ReactNode
  readonly note?: string
}) {
  return (
    <View className="gap-1">
      <View className="min-h-6 flex-row items-center justify-between gap-2">
        <Text variant="label" accessibilityRole="header">
          {title}
        </Text>
        {mark}
      </View>
      <View>{children}</View>
      {note === undefined ? null : <Text variant="caption">{note}</Text>}
    </View>
  )
}

function FixedRow({
  title,
  last = false,
}: {
  readonly title: string
  readonly last?: boolean
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${title}, always asks you`}
      className={`min-h-11 flex-row items-center gap-3 py-2.5 ${last ? '' : 'border-b border-border'}`}
    >
      <Icon name="lock" className="size-4.5" colorClassName="accent-muted" />
      <Text className="flex-1">{title}</Text>
      <Text variant="caption">Asks you</Text>
    </View>
  )
}

/**
 * The Athlete's Coach Settings, each change saved at once as one
 * `setCoachSettings` Command, so it works offline and the other phones
 * follow. A notification for something the Coach no longer does on its own
 * shows as off and cannot change, and says why.
 */
export function CoachSettingsForm() {
  const db = useDatabase()
  const settings = useLiveQuery(readCoachSettings, COACH_SETTINGS_TABLES)
  const unsent = useLiveQuery(readUnsent, UNSENT_TABLES)
  const permission = useNotifyPermission()
  const { confirm, mark } = useSavedConfirmation()
  const [saved, setSaved] = useActionState(chose<Section | null>, null)
  const [open, setOpen] = useActionState(chose<TimeField | null>, null)
  const shown = notifies(settings)

  const save = (section: Section, change: Partial<CoachSettings>) => {
    const next = { ...settings, ...change }
    saveChange(db, { name: 'setCoachSettings', payload: next })
    confirm()
    startTransition(() => setSaved(section))
    const before = notifies(settings)
    const after = notifies(next)
    const turnedOn =
      (after.proposal && !before.proposal) ||
      (after.question && !before.question) ||
      (next.dailyReminder && !settings.dailyReminder)
    if (turnedOn && permission === 'undetermined') NOTIFIER.ask()
    scheduleReminders(db, NOTIFIER, new Date()).catch((error: unknown) =>
      Sentry.captureException(error)
    )
  }
  const markFor = (section: Section) => (saved === section ? mark : null)
  const toggle = (field: TimeField) =>
    startTransition(() => setOpen(open === field ? null : field))
  const time = (section: Section, field: TimeField) => ({
    value: settings[field],
    open: open === field,
    onToggle: () => toggle(field),
    onChange: (value: string) => save(section, { [field]: value }),
  })

  return (
    <View className="gap-6">
      {permission === 'denied' ? (
        <Notice
          testID="notifications-off"
          icon="bell-off"
          title="Notifications are off for TrainWise"
          body="Your choices below are kept, but this phone shows none until you allow them in Settings."
          action={{
            label: 'Open Settings',
            onPress: () => Linking.openSettings(),
          }}
        />
      ) : null}
      {unsent ? (
        <Notice
          testID="coach-settings-unsent"
          icon="offline"
          title="Saved on this phone"
          body="Your other phones follow once this one is back online."
        />
      ) : null}
      <SectionOf title="Notifications" mark={markFor('notifications')}>
        <SwitchRow
          testID="notify-proposals"
          label="Proposals"
          detail={
            settings.prepareProposals
              ? 'When a change to your plan or a Threshold waits for you'
              : 'Off while the Coach prepares no Proposals'
          }
          value={shown.proposal}
          disabled={!settings.prepareProposals}
          onChange={(value) =>
            save('notifications', { notifyProposals: value })
          }
        />
        <View className="border-b border-border" />
        <SwitchRow
          testID="notify-questions"
          label="Questions after an activity"
          detail={
            settings.lookAtActivities
              ? 'When the Coach has a one-tap question about an activity'
              : 'Off while the Coach does not look at your activities'
          }
          value={shown.question}
          disabled={!settings.lookAtActivities}
          onChange={(value) =>
            save('notifications', { notifyQuestions: value })
          }
        />
        <View className="border-b border-border" />
        <SwitchRow
          testID="daily-reminder"
          label="Daily reminder"
          detail="Today's workout, on each day you train"
          value={settings.dailyReminder}
          onChange={(value) => save('notifications', { dailyReminder: value })}
        />
        {settings.dailyReminder ? (
          <View className="border-t border-border">
            <TimeRow
              testID="reminder-at"
              label="Remind me at"
              last
              {...time('notifications', 'reminderAt')}
            />
          </View>
        ) : null}
      </SectionOf>
      <SectionOf
        title="Quiet hours"
        mark={markFor('quiet')}
        note={
          settings.quietHours
            ? 'Anything that arrives in them waits until they end, the daily reminder too.'
            : undefined
        }
      >
        <SwitchRow
          testID="quiet-hours"
          label="Quiet hours"
          detail="No notifications while you rest"
          value={settings.quietHours}
          onChange={(value) => save('quiet', { quietHours: value })}
        />
        {settings.quietHours ? (
          <View className="border-t border-border">
            <TimeRow
              testID="quiet-from"
              label="From"
              {...time('quiet', 'quietFrom')}
            />
            <TimeRow
              testID="quiet-until"
              label="Until"
              last
              {...time('quiet', 'quietUntil')}
            />
          </View>
        ) : null}
      </SectionOf>
      <SectionOf title="The Coach may, on its own" mark={markFor('alone')}>
        <SwitchRow
          testID="look-at-activities"
          label="Look at your activities"
          detail="Ask a question when one went differently from its workout"
          value={settings.lookAtActivities}
          onChange={(value) => save('alone', { lookAtActivities: value })}
        />
        <View className="border-b border-border" />
        <SwitchRow
          testID="prepare-proposals"
          label="Prepare Proposals"
          detail="When you miss a workout or a Threshold moves"
          value={settings.prepareProposals}
          onChange={(value) => save('alone', { prepareProposals: value })}
        />
      </SectionOf>
      <SectionOf
        title="Always waits for your approval"
        mark={null}
        note="The Coach prepares these as a Proposal. Nothing changes until you approve it."
      >
        <FixedRow title="Changing your plan" />
        <FixedRow title="Sending workouts to your watch" />
        <FixedRow title="Changing your Goal Events" last />
      </SectionOf>
    </View>
  )
}
