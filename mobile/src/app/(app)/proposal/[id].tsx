import { router, useLocalSearchParams } from 'expo-router'
import { View } from 'react-native'

import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { keepTogether } from '@/format/format'
import { useLiveQuery } from '@/db/live-query'
import { updateState } from '@/db/schema'
import {
  Care,
  ProposalAnswered,
  spokenChange,
  spokenWeek,
  useProposalAnswers,
  useProposalViews,
} from '@/plan/proposal-card'
import type { ProposalChange, ProposalSide } from '@/plan/proposal-view'
import { updateNow } from '@/update/background'
import { screenState } from '@/update/screen-state'
import { Button } from '@/ui/button'
import { Stacking } from '@/ui/stacking'
import { Placeholder, PlaceholderBlock } from '@/ui/placeholder'
import { Screen } from '@/ui/screen'
import { SPORT_FILLS } from '@/ui/sport'
import { EmptyState, ErrorState } from '@/ui/states'
import { Text } from '@/ui/text'
import { Waiting } from '@/ui/waiting'
import { dismissRefused } from '@/outbox/outbox'
import { paramsOf } from '@/what-if/change'
import { explore } from '@/what-if/explore'
import {
  PROPOSED_TABLES,
  readRefusedScenarios,
  refusedScenarioFor,
} from '@/what-if/proposed'

const UPDATE_TABLES = [updateState]
const readUpdate = (db: Database) => db.select().from(updateState).get()

const TITLE = 'A change to your plan'

/** A Proposal with every change it makes, why, and what it does to the Week, read from the phone so it opens offline. */
export default function ProposalScreen() {
  const { id, from } = useLocalSearchParams<{
    id: string
    /** The screen it was opened from, such as Home, for the link back. */
    from?: string
  }>()
  const back = from ?? 'Home'
  const backTo = from === 'Plan' ? '/plan' : '/'
  const db = useDatabase()
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const proposal = useProposalViews().find((each) => each.id === id)
  const { approve, decline } = useProposalAnswers()
  const notProposed = refusedScenarioFor(
    useLiveQuery(readRefusedScenarios, PROPOSED_TABLES),
    id
  )

  if (proposal === undefined) {
    const state = screenState(false, update)
    const retry = () => void updateNow(db)
    // Looking again asks afresh, so the refusal has been seen and goes.
    const lookAgain = () => {
      if (notProposed === undefined) return
      dismissRefused(db, notProposed.outboxId)
      router.replace({
        pathname: '/what-if/answer',
        params: {
          ...paramsOf(notProposed.change),
          at: explore(notProposed.change),
        },
      })
    }
    return (
      <Screen title={TITLE} back={back} backTo={backTo}>
        {notProposed !== undefined ? (
          <View testID="proposal-not-proposed">
            <ErrorState
              title={
                notProposed.tooLarge
                  ? 'Too much of your season for one change'
                  : 'Your plan changed since this what-if'
              }
              message={
                notProposed.tooLarge
                  ? 'Planned again on your plan as it is now, this what-if changes more than one Proposal can hold, so it was not proposed. Your plan stays as it is.'
                  : 'It no longer fits your plan as it is now, so it was not proposed. Your plan stays as it is.'
              }
              action={{ label: 'Look at it again', onPress: lookAgain }}
            />
          </View>
        ) : state === 'offline' ? (
          <ErrorState
            title="No signal yet"
            message="TrainWise needs signal once to bring in this change. After that it stays on this phone."
            onRetry={retry}
          />
        ) : state === 'failed' ? (
          <ErrorState
            title="This change did not come in"
            message="TrainWise could not reach its server. Trying again usually works."
            onRetry={retry}
          />
        ) : (
          <Waiting
            waiting={state === 'loading'}
            placeholder={<ProposalPlaceholder />}
            longer="Bringing in this change is taking longer than usual. It shows here once it arrives."
          >
            <EmptyState
              title="This change is no longer waiting"
              message="It was answered, or your plan moved on since it was proposed. The Plan tab shows your plan as it is."
            />
          </Waiting>
        )}
      </Screen>
    )
  }

  // Back to the card, which shows the answer until the Update after it.
  const answer = (send: (id: string) => Promise<unknown>) => () => {
    const sent = send(proposal.id)
    if (router.canGoBack()) router.back()
    else router.replace(backTo)
    return sent
  }

  return (
    <Screen
      title={TITLE}
      eyebrow={proposal.draftedLong}
      back={back}
      backTo={backTo}
      footer={
        proposal.answer === null ? (
          <>
            {proposal.approvable ? (
              <Button
                testID="approve-proposal-screen"
                label="Accept"
                onPress={answer(approve)}
              />
            ) : null}
            <Button
              testID="decline-proposal-screen"
              variant="outline"
              label="Decline"
              onPress={answer(decline)}
            />
          </>
        ) : undefined
      }
    >
      <Text testID="proposal-summary" className="-mt-2">
        {proposal.count}.{' '}
        {proposal.approvable
          ? 'Nothing changes until you accept it.'
          : 'Your plan changed since this was proposed, so it can no longer be accepted.'}
      </Text>
      {proposal.answer === null ? null : (
        <ProposalAnswered answer={proposal.answer} />
      )}
      {proposal.why.length === 0 ? null : (
        <View className="gap-2">
          <Text variant="heading">Why</Text>
          {proposal.why.map((line) =>
            line === proposal.care ? (
              <Care key={line} line={line} />
            ) : (
              <Text key={line}>{line}</Text>
            )
          )}
        </View>
      )}
      <Text variant="heading">What changes</Text>
      {proposal.weeks.map((week) => (
        <View key={week.label} className="gap-3">
          <Text variant="label" tone="muted">
            {week.label}
          </Text>
          {week.changes.map((change) => (
            <Change key={change.key} change={change} />
          ))}
          <View
            accessible
            accessibilityLabel={spokenWeek(week)}
            className="gap-2"
          >
            <LoadBar label="Before" week={week} side="before" />
            <LoadBar label="After" week={week} side="after" />
          </View>
          <Text variant="caption">
            The week's planned Training Load and time.
          </Text>
        </View>
      ))}
    </Screen>
  )
}

function Change({ change }: { readonly change: ProposalChange }) {
  return (
    <View testID="proposal-change" className="gap-1.5">
      <View
        accessible
        accessibilityLabel={spokenChange(change)}
        className="gap-1.5"
      >
        <Text variant="label">{change.longDay}</Text>
        <View className="rounded-xl bg-surface px-3">
          <Side
            label="Before"
            side={change.before}
            none="Nothing planned"
            muted
          />
          <View className="h-px bg-border" />
          <Side label="After" side={change.after} none="Removed" />
        </View>
      </View>
      {change.why.map((line) => (
        <Text key={line} variant="caption">
          {line}
        </Text>
      ))}
    </View>
  )
}

function Side({
  label,
  side,
  none,
  muted = false,
}: {
  readonly label: string
  readonly side: ProposalSide | undefined
  readonly none: string
  readonly muted?: boolean
}) {
  const tone = muted ? 'muted' : 'foreground'
  return (
    // At the accessibility text sizes the label goes above, so neither column is squeezed letter by letter.
    <Stacking>
      {(stacked) => (
        <View className={`gap-2.5 py-2.5 ${stacked ? '' : 'flex-row'}`}>
          <Text
            variant="caption"
            tone={tone}
            className={`font-semibold ${stacked ? '' : 'w-14'}`}
          >
            {label}
          </Text>
          {side === undefined ? (
            <Text
              tone={tone}
              className={`text-md font-medium ${stacked ? '' : 'flex-1'}`}
            >
              {none}
            </Text>
          ) : (
            <View className={`gap-0.5 ${stacked ? '' : 'flex-1'}`}>
              <View className="flex-row items-center gap-1.5">
                <View
                  className={`size-2 rounded-full ${SPORT_FILLS[side.sport]} ${muted ? 'opacity-60' : ''}`}
                />
                <Text tone={tone} className="flex-1 text-md font-semibold">
                  {side.title}
                </Text>
              </View>
              <Text variant="caption" tone={tone}>
                {keepTogether(side.detail)}
              </Text>
              {side.exercises?.map((line, at) => (
                <Text
                  key={`${at}-${line}`}
                  testID="proposal-exercise"
                  variant="caption"
                  tone={tone}
                >
                  {keepTogether(line)}
                </Text>
              ))}
            </View>
          )}
        </View>
      )}
    </Stacking>
  )
}

function LoadBar({
  label,
  week,
  side,
}: {
  readonly label: string
  readonly week: {
    readonly load: { readonly before: number; readonly after: number }
    readonly time: { readonly before: string; readonly after: string }
  }
  readonly side: 'before' | 'after'
}) {
  const most = Math.max(week.load.before, week.load.after, 1)
  const after = side === 'after'
  return (
    <View className="gap-1">
      <View className="flex-row flex-wrap justify-between gap-x-3">
        <Text
          variant="caption"
          tone={after ? 'foreground' : 'muted'}
          className={after ? 'font-semibold' : ''}
        >
          {label}
        </Text>
        <Text
          variant="caption"
          tone={after ? 'foreground' : 'muted'}
          className={after ? 'font-semibold' : ''}
        >
          {keepTogether(`Load ${week.load[side]} · ${week.time[side]}`)}
        </Text>
      </View>
      <View className="h-2.5 rounded-full bg-border">
        <View
          className={`h-2.5 rounded-full ${after ? 'bg-foreground' : 'bg-muted'}`}
          style={{ width: `${(100 * week.load[side]) / most}%` }}
        />
      </View>
    </View>
  )
}

function ProposalPlaceholder() {
  return (
    <Placeholder label="Bringing in this change">
      <View className="gap-3">
        <PlaceholderBlock className="h-4 w-48" />
        <PlaceholderBlock className="h-16 w-full" />
        <PlaceholderBlock className="h-36 w-full" />
        <PlaceholderBlock className="h-36 w-full" />
      </View>
    </Placeholder>
  )
}
