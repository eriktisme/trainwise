import type { Interruption } from '@repo/contracts'
import { router } from 'expo-router'
import { View } from 'react-native'
import Animated from 'react-native-reanimated'

import { gotNoAnswer } from '@/api/status'
import { startChange } from '@/subscription/start-change'
import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { seasonPlanVersions } from '@/db/schema'
import { DraftToAnswer } from '@/plan/draft-card'
import { ACCEPTED_PROPOSAL_TABLES, draftCannotAccept } from '@/plan/rows'
import { usePlans } from '@/plan/use-plans'
import { useChosenSports } from '@/sports/sports-form'
import { describeTimeOff, readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { previewOf } from '@/time-off/preview'
import {
  dateOf,
  SPORT_NAMES,
  sportsToOffer,
  TYPE_NAMES,
} from '@/time-off/rules'
import { useToday } from '@/time-off/today'
import { Button } from '@/ui/button'
import { saved } from '@/ui/haptics'
import { Icon } from '@/ui/icon'
import { fadeIn, useReduceMotion } from '@/ui/motion'
import { Placeholder, PlaceholderBlock } from '@/ui/placeholder'
import { Text } from '@/ui/text'
import { Waiting } from '@/ui/waiting'
import { UPDATE_TABLES, readUpdate } from '@/update/state'
import { OUTBOX_TABLES, readCommands } from '@/outbox/outbox'

import { addDraftedTimeOff } from './add-time-off'
import { answerTimeOffDraft } from './rows'
import { REDRAFT_WORDS, redraftOf, timeOffDraftView } from './time-off-draft'
import type { TurnRow } from './turn'

const readVersionIds = (db: Database) =>
  db
    .select({ id: seasonPlanVersions.id })
    .from(seasonPlanVersions)
    .all()
    .map(({ id }) => id)
const VERSION_TABLES = [seasonPlanVersions]

/** The time off the Coach drafted in a turn, each added with a tap before anything changes. */
export function TimeOffDrafts({ turn }: { readonly turn: TurnRow }) {
  return turn.timeOffDrafts.map((draft) => (
    <TimeOffDraftCard key={draft.id} turn={turn} draft={draft} />
  ))
}

function TimeOffDraftCard({
  turn,
  draft,
}: {
  readonly turn: TurnRow
  readonly draft: Interruption
}) {
  const db = useDatabase()
  const today = useToday()
  const chosen = useChosenSports()
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const view = timeOffDraftView({
    draft,
    today,
    answer: turn.timeOffAnswers[draft.id],
    timeOff,
  })
  const add = () =>
    startChange(db, (write) => {
      // Adding time off is not a refusal, so it is the saved-form tap, never the warning.
      saved()
      return addDraftedTimeOff(db, write, turn.id, draft)
    })
  if (view.state === 'added')
    return (
      <View testID="time-off-draft-added" className="gap-3">
        <Line icon="check">Added to your time off.</Line>
        {view.draftId === undefined ? null : (
          <Redrafted draftId={view.draftId} />
        )}
      </View>
    )
  if (view.state === 'over')
    return (
      <Line icon="clock" testID="time-off-draft-over">
        This time off is over, so it was not added and your plan stays as it is.
      </Line>
    )
  if (view.state === 'declined')
    return (
      <Box testID="time-off-draft-declined">
        <Text className="font-semibold">Not added</Text>
        <Text variant="caption" tone="foreground">
          Your plan stays as it is.
        </Text>
        <View className="self-start">
          <Button
            testID="time-off-draft-undo"
            variant="outline"
            label="Add it after all"
            onPress={add}
          />
        </View>
      </Box>
    )
  return (
    <DraftedTimeOff
      draft={draft}
      today={today}
      chosen={chosen}
      onAdd={add}
      onChange={() =>
        startChange(db, () =>
          router.push({
            pathname: '/time-off/add',
            params: { from: 'Coach', turn: turn.id, draft: draft.id },
          })
        )
      }
      onDecline={() => answerTimeOffDraft(db, turn.id, draft.id, 'declined')}
    />
  )
}

/** Time off the Coach drafted, waiting for the Athlete's tap: Add time off, the one next step. */
export function DraftedTimeOff({
  draft,
  today,
  chosen,
  onAdd,
  onChange,
  onDecline,
}: {
  readonly draft: Interruption
  readonly today: string
  readonly chosen: ReturnType<typeof useChosenSports>
  readonly onAdd: () => unknown
  readonly onChange: () => unknown
  readonly onDecline: () => unknown
}) {
  const still = useReduceMotion()
  const stillPossible = draft.stillPossible ?? []
  const rows = [
    { label: 'What', value: TYPE_NAMES[draft.type] },
    { label: 'When', value: describeTimeOff(draft, dateOf(today)).detail },
    {
      label: 'What you can still do',
      value:
        stillPossible.length === 0
          ? 'No training'
          : stillPossible.map((sport) => SPORT_NAMES[sport]).join(' and '),
    },
  ]
  const preview = previewOf(
    { ...draft, easeBack: draft.easeBack ?? false, stillPossible },
    dateOf(today),
    sportsToOffer(chosen, stillPossible)
  ).join(' ')
  return (
    <Animated.View
      testID="time-off-draft"
      style={fadeIn(still)}
      className="gap-3 rounded-2xl border border-border bg-accent-soft p-4"
    >
      <View className="gap-1">
        <Text variant="heading" accessibilityRole="header">
          Add this time off?
        </Text>
        <Text variant="caption" tone="foreground">
          The Coach drafted it from what you said. Nothing changes until you add
          it.
        </Text>
      </View>
      <View className="gap-2">
        {rows.map(({ label, value }) => (
          <View
            key={label}
            accessible
            accessibilityLabel={`${label}: ${value}`}
            className="gap-0.5"
          >
            <Text variant="label">{label}</Text>
            <Text className="font-medium">{value}</Text>
          </View>
        ))}
      </View>
      <Text variant="caption" tone="foreground">
        {preview}
      </Text>
      <Button
        testID="time-off-draft-add"
        label="Add time off"
        onPress={onAdd}
      />
      <View className="flex-row flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Button
          testID="time-off-draft-change"
          variant="outline"
          label="Change"
          onPress={onChange}
        />
        {/* Pulled down by its own padding, so the card is as roomy below as above. */}
        <View className="-mb-2">
          <Button
            testID="time-off-draft-decline"
            variant="plain"
            label="Not now"
            onPress={onDecline}
          />
        </View>
      </View>
    </Animated.View>
  )
}

/** Added here: the new Draft of the plan, answered in place once it arrives, or why it has not. */
function Redrafted({ draftId }: { readonly draftId: string }) {
  const { current, draft } = usePlans()
  const sending = useLiveQuery(readCommands, OUTBOX_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const versionIds = useLiveQuery(readVersionIds, VERSION_TABLES)
  const cannotAccept = useLiveQuery(draftCannotAccept, ACCEPTED_PROPOSAL_TABLES)
  const redraft = redraftOf({
    draftId,
    waitingDraftId: draft?.id,
    versionIds,
    outbox: sending,
    failure: update?.failure ?? null,
  })
  return (
    <Waiting
      waiting={redraft === 'waiting'}
      longer="This is taking longer than usual. The new draft shows on the Plan tab when it is ready."
      placeholder={
        <Placeholder label="Drafting your plan again">
          <View className="gap-2 rounded-2xl bg-surface p-4">
            <PlaceholderBlock className="h-3.5 w-2/3" />
            <PlaceholderBlock className="h-3.5 w-11/12" />
          </View>
        </Placeholder>
      }
    >
      {redraft === 'arrived' && draft !== undefined ? (
        <DraftToAnswer
          cannotAccept={cannotAccept}
          current={current}
          draft={draft}
        />
      ) : redraft === 'waiting' || redraft === 'arrived' ? null : (
        <Line
          icon={
            redraft === 'done'
              ? 'check'
              : gotNoAnswer(redraft)
                ? 'offline'
                : 'caution'
          }
          testID={`time-off-redraft-${redraft}`}
        >
          {REDRAFT_WORDS[redraft]}
        </Line>
      )}
    </Waiting>
  )
}

function Box({
  testID,
  children,
}: {
  readonly testID: string
  readonly children: React.ReactNode
}) {
  const still = useReduceMotion()
  return (
    <Animated.View
      testID={testID}
      style={fadeIn(still)}
      className="gap-2 rounded-2xl bg-surface p-4"
    >
      {children}
    </Animated.View>
  )
}

function Line({
  icon,
  testID,
  children,
}: {
  readonly icon: 'check' | 'offline' | 'caution' | 'clock'
  readonly testID?: string
  readonly children: string
}) {
  return (
    <View testID={testID} className="flex-row items-start gap-2">
      <Icon
        name={icon}
        size={16}
        line="caption"
        colorClassName={
          icon === 'check' ? 'accent-positive' : 'accent-foreground'
        }
      />
      <Text variant="caption" tone="foreground" className="flex-1">
        {children}
      </Text>
    </View>
  )
}
