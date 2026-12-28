import { router, useLocalSearchParams } from 'expo-router'
import { View } from 'react-native'

import { subscribeAgain, useAccessEnded } from '@/subscription/ended'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import {
  Care,
  ProposalAnswered,
  useProposalAnswers,
  useProposalViews,
} from '@/plan/proposal-card'
import { ChangeRows, WeekLoads } from '@/plan/proposal-parts'
import { updateNow } from '@/update/background'
import { screenState } from '@/update/screen-state'
import { UpdateFailed } from '@/update/update-failed'
import { Button } from '@/ui/button'
import { Placeholder, PlaceholderBlock } from '@/ui/placeholder'
import { Screen } from '@/ui/screen'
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
  type WhyNotProposed,
} from '@/what-if/proposed'
import { UPDATE_TABLES, readUpdate } from '@/update/state'

const TITLE = 'A change to your plan'

/** A Proposal with every change it makes, why, and what it does to the Week, read from the phone so it opens offline. */
const NOT_PROPOSED: Readonly<
  Record<WhyNotProposed, { readonly title: string; readonly message: string }>
> = {
  'too large': {
    title: 'Too much of your season for one change',
    message:
      'Planned again on your plan as it is now, this what-if changes more than one Proposal can hold, so it was not proposed. Your plan stays as it is.',
  },
  'no access': {
    title: 'Your plan stays as it is',
    message:
      'This what-if was not proposed, because changing your plan comes with a subscription.',
  },
  'plan changed': {
    title: 'Your plan changed since this what-if',
    message:
      'It no longer fits your plan as it is now, so it was not proposed. Your plan stays as it is.',
  },
}

export default function ProposalScreen() {
  const { id, from } = useLocalSearchParams<{
    id: string
    /** The screen it was opened from, such as Home, for the link back. */
    from?: string
  }>()
  const back = from ?? 'Home'
  const backTo =
    from === 'Plan' ? '/plan' : from === 'Waiting for you' ? '/waiting' : '/'
  const db = useDatabase()
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const proposal = useProposalViews().find((each) => each.id === id)
  const { approve, decline } = useProposalAnswers()
  const ended = useAccessEnded()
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
              {...NOT_PROPOSED[notProposed.why]}
              action={
                ended === undefined
                  ? { label: 'Look at it again', onPress: lookAgain }
                  : { label: 'Subscribe', onPress: subscribeAgain }
              }
            />
          </View>
        ) : state === 'offline' ? (
          <ErrorState
            title="No signal yet"
            message="TrainWise needs signal once to bring in this change. After that it stays on this phone."
            onRetry={retry}
          />
        ) : state === 'failed' ? (
          <UpdateFailed title="This change did not come in" onRetry={retry} />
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
  const answer = (send: (id: string) => Promise<unknown> | undefined) => () => {
    const sent = send(proposal.id)
    // Nothing sent, so the way to subscribe opened over this screen.
    if (sent === undefined) return undefined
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
            {proposal.cannotAccept === undefined ? (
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
        {proposal.cannotAccept ?? 'Nothing changes until you accept it.'}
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
      <View className="gap-2">
        <Text variant="heading">What changes</Text>
        {proposal.weeks.map((week) => (
          <View key={week.label} className="gap-1">
            <Text variant="label" tone="muted">
              {week.label}
            </Text>
            <ChangeRows changes={week.changes} detailed />
          </View>
        ))}
      </View>
      <WeekLoads weeks={proposal.weeks} />
    </Screen>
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
