import type { CoachSettings } from '@repo/contracts'
import * as Sentry from '@sentry/react-native'
import { and, eq } from 'drizzle-orm'
import { type ReactNode, startTransition, useActionState, useRef } from 'react'
import { Linking, View } from 'react-native'

import { gotNoAnswer } from '@/api/status'
import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { outbox, updateState } from '@/db/schema'
import {
  afterQuiet,
  atClock,
  COACH_SETTINGS_TABLES,
  isQuiet,
  notifies,
  readCoachSettings,
} from '@/notifications/coach-settings'
import { NOTIFIER } from '@/notifications/notifier'
import { useNotifyPermission } from '@/notifications/permission'
import { scheduleReminders } from '@/notifications/reminder'
import { saveChange } from '@/outbox/send'
import { retellCheckIn } from '@/update/background'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { Stacking } from '@/ui/stacking'
import { useSavedConfirmation } from '@/ui/saved'
import { SwitchRow } from '@/ui/switch-row'
import { Text } from '@/ui/text'
import { TimeRow } from '@/ui/time-row'

type Section = 'notifications' | 'quiet' | 'alone'

type TimeField = 'reminderAt' | 'quietFrom' | 'quietUntil'

// Offline with a change not yet sent, so the Athlete knows their other phones have yet to follow.
const readUnsent = (db: Database): boolean =>
  gotNoAnswer(db.select().from(updateState).get()?.failure) &&
  db
    .select({ id: outbox.id })
    .from(outbox)
    .where(
      and(eq(outbox.name, 'setCoachSettings'), eq(outbox.status, 'waiting'))
    )
    .get() !== undefined

const UNSENT_TABLES = [updateState, outbox]

const chose = <T,>(_: T, next: T) => next

// Long enough for the wheel to come to rest, so turning it sends one Command.
const WHEEL_SETTLES_MS = 800

// The reminder never moves to another day, so quiet hours that end the next day leave it out.
const reminderNote = (settings: CoachSettings): string | undefined => {
  const today = new Date()
  const at = atClock(today, settings.reminderAt)
  if (!settings.dailyReminder || !isQuiet(settings, at)) return undefined
  return afterQuiet(settings, at).getDate() === today.getDate()
    ? `This is in your quiet hours, so it comes at ${settings.quietUntil}.`
    : 'This is in your quiet hours, which end the next day, so no reminder comes.'
}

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
          size={18}
          line="body"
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
            variant="onCaution"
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
    <Stacking>
      {(stacked) => (
        <View
          accessible
          accessibilityLabel={`${title}, always asks you`}
          className={`min-h-11 flex-row items-center gap-3 py-2.5 ${last ? '' : 'border-b border-border'}`}
        >
          <Icon name="lock" size={18} colorClassName="accent-muted" />
          <View
            className={`flex-1 gap-0.5 ${stacked ? '' : 'flex-row items-center gap-3'}`}
          >
            <Text className={stacked ? '' : 'flex-1'}>{title}</Text>
            <Text variant="caption">Asks you</Text>
          </View>
        </View>
      )}
    </Stacking>
  )
}

/**
 * The Athlete's Coach Settings, each change saved at once as one
 * `setCoachSettings` Command naming only what changed, so it works offline
 * and the other phones follow; a time once its wheel comes to rest or
 * closes. A notification for something the Coach no longer does on its own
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
  const [turning, setTurning] = useActionState(
    chose<Partial<Record<TimeField, string>>>,
    {}
  )
  const wheel = useRef<{
    readonly field: TimeField
    readonly timer: ReturnType<typeof setTimeout>
    readonly settle: () => void
  } | null>(null)
  const shown = notifies(settings)

  const save = (section: Section, change: Partial<CoachSettings>) => {
    const next = { ...settings, ...change }
    saveChange(db, { name: 'setCoachSettings', payload: change })
    confirm()
    startTransition(() => setSaved(section))
    const before = notifies(settings)
    const after = notifies(next)
    const turnedOn =
      (after.proposal && !before.proposal) ||
      (after.question && !before.question) ||
      (after.checkIn && !before.checkIn) ||
      (after.insight && !before.insight) ||
      (after.weeklyReview && !before.weeklyReview) ||
      (after.workoutReview && !before.workoutReview) ||
      (next.dailyReminder && !settings.dailyReminder)
    if (turnedOn && permission === 'undetermined') NOTIFIER.ask()
    scheduleReminders(db, NOTIFIER, new Date()).catch((error: unknown) =>
      Sentry.captureException(error)
    )
    if (before.checkIn && !after.checkIn) retellCheckIn(db)
  }
  const markFor = (section: Section) => (saved === section ? mark : null)
  const settleWheel = () => {
    const turned = wheel.current
    if (turned === null) return
    clearTimeout(turned.timer)
    turned.settle()
  }
  const turn = (section: Section, field: TimeField, value: string) => {
    if (wheel.current?.field !== field) settleWheel()
    else clearTimeout(wheel.current.timer)
    const settle = () => {
      wheel.current = null
      if (readCoachSettings(db)[field] !== value)
        save(section, { [field]: value })
      startTransition(() => setTurning({}))
    }
    wheel.current = {
      field,
      settle,
      timer: setTimeout(settle, WHEEL_SETTLES_MS),
    }
    startTransition(() => setTurning({ [field]: value }))
  }
  const toggle = (field: TimeField) => {
    settleWheel()
    startTransition(() => setOpen(open === field ? null : field))
  }
  const time = (section: Section, field: TimeField) => ({
    value: turning[field] ?? settings[field],
    open: open === field,
    onToggle: () => toggle(field),
    onChange: (value: string) => turn(section, field, value),
  })
  const note = reminderNote({ ...settings, ...turning })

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
          testID="notify-insights"
          label="Insights"
          detail="When TrainWise notices something, with its Proposal when it suggests a change"
          value={shown.insight}
          onChange={(value) => save('notifications', { notifyInsights: value })}
        />
        <View className="border-b border-border" />
        <SwitchRow
          testID="notify-weekly-review"
          label="Weekly Review"
          detail="On Monday morning, when last week is looked back on; it waits on Home either way"
          value={shown.weeklyReview}
          onChange={(value) =>
            save('notifications', { notifyWeeklyReview: value })
          }
        />
        <View className="border-b border-border" />
        <SwitchRow
          testID="notify-workout-reviews"
          label="Workout Reviews"
          detail={
            settings.lookAtActivities
              ? 'When the Coach looks back on a Workout that stood out; it waits for you either way'
              : 'Off while the Coach does not look at your Activities'
          }
          value={shown.workoutReview}
          disabled={!settings.lookAtActivities}
          onChange={(value) =>
            save('notifications', { notifyWorkoutReviews: value })
          }
        />
        <View className="border-b border-border" />
        <SwitchRow
          testID="notify-questions"
          label="Questions after an Activity"
          detail={
            settings.lookAtActivities
              ? 'When the Coach has a one-tap question about an Activity'
              : 'Off while the Coach does not look at your Activities'
          }
          value={shown.question}
          disabled={!settings.lookAtActivities}
          onChange={(value) =>
            save('notifications', { notifyQuestions: value })
          }
        />
        <View className="border-b border-border" />
        <SwitchRow
          testID="notify-check-ins"
          label="Check-ins"
          detail="When TrainWise asks how you feel today, which waits on Home either way"
          value={shown.checkIn}
          onChange={(value) => save('notifications', { notifyCheckIns: value })}
        />
        <View className="border-b border-border" />
        <SwitchRow
          testID="daily-reminder"
          label="Daily reminder"
          detail="Today’s Workout, on each day you train"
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
            {note === undefined ? null : (
              <Text
                testID="reminder-quiet"
                variant="caption"
                className="pb-2.5"
              >
                {note}
              </Text>
            )}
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
          label="Look at your Activities"
          detail="Ask a question when one went differently from its Workout"
          value={settings.lookAtActivities}
          onChange={(value) => save('alone', { lookAtActivities: value })}
        />
        <View className="border-b border-border" />
        <SwitchRow
          testID="prepare-proposals"
          label="Prepare Proposals"
          detail="When you miss a Workout or a Threshold moves"
          value={settings.prepareProposals}
          onChange={(value) => save('alone', { prepareProposals: value })}
        />
      </SectionOf>
      <SectionOf
        title="Always waits for you to accept it"
        mark={null}
        note="The Coach prepares these as a Proposal. Nothing changes until you accept it."
      >
        <FixedRow title="Changing your plan" />
        <FixedRow title="Sending Workouts to your watch" />
        <FixedRow title="Changing your Goal Events" last />
      </SectionOf>
    </View>
  )
}
