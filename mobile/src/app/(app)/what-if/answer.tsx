import type { ScenarioChange } from '@repo/contracts'
import { router, useLocalSearchParams } from 'expo-router'
import { useRef } from 'react'
import { View } from 'react-native'

import { startChange } from '@/subscription/start-change'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { GOAL_EVENT_TABLES, readGoalEvents } from '@/goal-events/rows'
import { newId } from '@/outbox/send'
import { readTimeOff, TIME_OFF_TABLES } from '@/time-off/list'
import { useToday } from '@/time-off/today'
import { updateNow } from '@/update/background'
import { Button } from '@/ui/button'
import { Screen } from '@/ui/screen'
import { Stacking } from '@/ui/stacking'
import { EmptyState, ErrorState } from '@/ui/states'
import { Text } from '@/ui/text'
import { Waiting } from '@/ui/waiting'
import {
  type AnswerFacts,
  type AnswerView,
  answerView,
  failureOf,
  refusalOf,
  type Said,
  type WayOn,
} from '@/what-if/answer'
import {
  AnswerPlaceholder,
  ChangedWeeks,
  EventCompare,
  NotProposal,
} from '@/what-if/answer-parts'
import { changeOf, paramsOf, questionOf } from '@/what-if/change'
import { type Explored, explore, useExplored } from '@/what-if/explore'

const ACCEPT_FIRST = 'You accept it before anything changes.'

const tryAnother = () => {
  if (router.canGoBack()) router.back()
  else router.replace('/what-if')
}

const goTo = (way: WayOn) =>
  way.to === 'availability'
    ? router.push({
        pathname: '/availability',
        params: { hours: String(way.hours), from: 'What if' },
      })
    : router.push({
        pathname: '/goal-event',
        params: { id: way.id, from: 'What if' },
      })

/** What the screen holds once the server answered, and the actions under it. */
type Shown =
  | { readonly kind: 'waiting' }
  | { readonly kind: 'not asked' }
  | { readonly kind: 'failed'; readonly said: Said; readonly retry: boolean }
  | { readonly kind: 'refused'; readonly said: Said }
  | { readonly kind: 'answered'; readonly answer: AnswerView }

const shownOf = (
  explored: Explored | undefined,
  change: ScenarioChange,
  facts: AnswerFacts
): Shown => {
  if (explored === undefined) return { kind: 'not asked' }
  if (explored.state === 'waiting') return { kind: 'waiting' }
  const { result } = explored
  if (!result.ok) {
    const { retry, ...said } = failureOf(result)
    return { kind: 'failed', said, retry }
  }
  const scenario = result.data
  if (scenario.status === 'refused')
    return {
      kind: 'refused',
      said: refusalOf(scenario.reason, scenario.breaks, change, facts),
    }
  return { kind: 'answered', answer: answerView(scenario, change, facts) }
}

/**
 * A what-if's answer, the answer first: what it does to each Goal Event, then
 * the Weeks it changes, then whether it can become a Proposal. The server
 * works it out, so it needs signal; nothing here changes the plan.
 */
export default function WhatIfAnswer() {
  const params = useLocalSearchParams()
  const db = useDatabase()
  const today = useToday()
  const events = useLiveQuery(readGoalEvents, GOAL_EVENT_TABLES)
  const timeOff = useLiveQuery(readTimeOff, TIME_OFF_TABLES)
  const at = typeof params.at === 'string' ? params.at : undefined
  const explored = useExplored(at)
  const proposed = useRef(false)
  const change = changeOf(params)
  const facts: AnswerFacts = { goalEvents: events, timeOff, today }

  if (change === undefined)
    return (
      <Screen title="What if" back="What if" backTo="/what-if">
        <EmptyState
          title="This what-if could not be read"
          message="Pick one from the list to ask it again."
        />
      </Screen>
    )

  const again = () => router.setParams({ at: explore(change) })
  const shown = shownOf(explored, change, facts)

  const propose = () =>
    startChange(db, (write) => {
      // A second tap, before the screen gives way to the Proposal, would draft a second one.
      if (proposed.current) return
      proposed.current = true
      const id = newId()
      write({ name: 'proposeScenario', payload: { id, change } })
      void updateNow(db)
      router.replace({
        pathname: '/proposal/[id]',
        params: { id, from: 'Plan' },
      })
    })

  const notProposal =
    shown.kind === 'answered' ? shown.answer.notProposal : undefined
  const footer =
    shown.kind === 'answered' ? (
      <>
        {notProposal === undefined ? (
          <>
            {/* At the accessibility text sizes the note moves to the end of the answer, so the footer leaves room to read it. */}
            <Stacking>
              {(stacked) =>
                stacked ? null : (
                  <Text variant="caption" className="text-center">
                    {ACCEPT_FIRST}
                  </Text>
                )
              }
            </Stacking>
            <Button
              testID="make-proposal"
              label="Make this a Proposal"
              onPress={propose}
            />
          </>
        ) : notProposal.way === undefined ? null : (
          <Button
            testID="what-if-way"
            label={notProposal.way.label}
            onPress={() => goTo(notProposal.way as WayOn)}
          />
        )}
        <Button
          testID="try-another"
          variant="outline"
          label="Try another what-if"
          onPress={tryAnother}
        />
      </>
    ) : shown.kind === 'refused' ? (
      <Button
        testID="change-what-if"
        variant="outline"
        label="Change the what-if"
        onPress={() =>
          router.replace({ pathname: '/what-if/ask', params: paramsOf(change) })
        }
      />
    ) : undefined

  return (
    <Screen
      title={questionOf(change, facts)}
      eyebrow="What if you"
      back="What if"
      backTo="/what-if"
      footer={footer}
    >
      <Text variant="caption" className="-mt-2">
        Planned on a copy. Your plan is unchanged.
      </Text>
      {shown.kind === 'not asked' ? (
        <EmptyState
          title="Not asked yet"
          message="TrainWise works this what-if out on its server when you ask."
          action={{ label: 'See what changes', onPress: again }}
        />
      ) : (
        <Waiting
          waiting={shown.kind === 'waiting'}
          placeholder={<AnswerPlaceholder />}
          longer="Working out this what-if is taking longer than usual. It shows here once it is ready."
        >
          {shown.kind === 'failed' ? (
            <View testID="what-if-failed">
              <ErrorState
                title={shown.said.title}
                message={shown.said.message}
                onRetry={shown.retry ? again : undefined}
              />
            </View>
          ) : shown.kind === 'refused' ? (
            <View testID="what-if-refused">
              <ErrorState
                title={shown.said.title}
                message={shown.said.message}
              />
            </View>
          ) : shown.kind === 'answered' ? (
            <View testID="what-if-answer" className="gap-5">
              {notProposal === undefined ? null : (
                <NotProposal said={notProposal} />
              )}
              {shown.answer.events.length === 0 ? null : (
                <View className="gap-4">
                  {shown.answer.events.map((event) => (
                    <EventCompare key={event.id} event={event} />
                  ))}
                </View>
              )}
              {shown.answer.tradeOffs.length === 0 ? null : (
                <View className="gap-1.5">
                  <Text variant="heading">What it gives up</Text>
                  {shown.answer.tradeOffs.map((line) => (
                    <Text key={line}>{line}</Text>
                  ))}
                </View>
              )}
              <ChangedWeeks answer={shown.answer} />
              {notProposal === undefined ? (
                <Stacking>
                  {(stacked) =>
                    stacked ? (
                      <Text variant="caption">{ACCEPT_FIRST}</Text>
                    ) : null
                  }
                </Stacking>
              ) : null}
            </View>
          ) : null}
        </Waiting>
      )}
    </Screen>
  )
}
