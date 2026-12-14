import type {
  PainArea,
  PainReport,
  PainSeverity,
  ReportPain,
} from '@repo/contracts'
import { router } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { AccessibilityInfo, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { answerPainDraft } from '@/coach/rows'
import type { Database } from '@/db/database'
import { useDatabase } from '@/db/context'
import { useLiveQuery } from '@/db/live-query'
import { outbox, painReports, updateState } from '@/db/schema'
import { newId, saveChange } from '@/outbox/send'
import { dayOf } from '@/plan/days'
import { PROPOSAL_TABLES, readProposals } from '@/plan/proposals'
import { readSeasonPlans, SEASON_PLAN_TABLES } from '@/plan/rows'
import { retellCheckIn, updateNow } from '@/update/background'
import { Button } from '@/ui/button'
import { Choice, ChoiceGrid } from '@/ui/choice'
import { ChoiceList } from '@/ui/choice-list'
import { FieldProblem } from '@/ui/field-problem'
import { saved } from '@/ui/haptics'
import { Icon } from '@/ui/icon'
import { fadeIn, useReduceMotion } from '@/ui/motion'
import { Placeholder, PlaceholderBlock } from '@/ui/placeholder'
import { Text } from '@/ui/text'
import { Waiting } from '@/ui/waiting'

import {
  AREA_NAMES,
  type PainAdvice,
  painAdvice,
  SEVERITY_CHOICES,
} from './advice'
import {
  type ComingDays,
  COMING_DAYS_WORDS,
  comingDaysOf,
  NEW_DRAFT,
  type PainDraft,
  problemsOf,
  reportedOf,
} from './report'

const AREAS = Object.keys(AREA_NAMES) as PainArea[]

const MOVEMENT_CHOICES = [
  { value: 'no', title: 'No, I move as usual', testID: 'pain-moves-as-usual' },
  {
    value: 'yes',
    title: 'Yes, such as a limp',
    testID: 'pain-changes-movement',
  },
] as const

/** What a report answers, with the line saying so above Something hurts, such as "From Tuesday's Easy run". */
export type PainAbout = { readonly words: string } & (
  | { readonly activityId: string }
  | { readonly checkInDay: string }
)

type PainEdit =
  | { readonly area: PainArea }
  | { readonly severity: PainSeverity }
  | { readonly changesMovement: boolean }
  | 'send'

/**
 * Something hurts: where, how much and whether it changes how they move,
 * as closed choices, then what to do, at once and with no signal, and the
 * Proposal that eases the coming days once it arrives.
 */
export function PainSheet({
  from,
  about,
  drafted,
}: {
  readonly from: string
  /** What this report answers: an Activity's question answered "it hurt", or a Check-in's soreness that hurts. */
  readonly about?: PainAbout
  /** A Pain Report the Coach drafted, whose answers start chosen and whose ID it is sent with, so it is reported once. */
  readonly drafted?: { readonly turnId: string; readonly draft: ReportPain }
}) {
  const db = useDatabase()
  const [draft, edit] = useActionState(
    (current: PainDraft, change: PainEdit): PainDraft => {
      if (change !== 'send') return { ...current, ...change }
      // A second tap before the answer shows would report the same pain twice.
      if (current.sent !== undefined) return current
      const reported = reportedOf(current)
      if (reported === undefined) return { ...current, tried: true }
      const payload = { id: drafted?.draft.id ?? newId(), ...reported }
      const earlier = readPainReports(db)
      saveChange(
        db,
        about === undefined
          ? { name: 'reportPain', payload }
          : 'activityId' in about
            ? {
                name: 'answerActivityQuestion',
                payload: {
                  activityId: about.activityId,
                  answer: 'it-hurt',
                  pain: payload,
                },
              }
            : {
                name: 'recordCheckIn',
                payload: {
                  day: about.checkInDay,
                  answers: [{ question: 'soreness', answer: 'it-hurts' }],
                  pain: payload,
                },
              }
      )
      const sent = { ...payload, reportedOn: dayOf(new Date()) }
      // Reporting pain is not a refusal, so it is the saved-form tap, never the warning.
      saved()
      const advice = painAdvice(sent, earlier)
      AccessibilityInfo.announceForAccessibility(
        [advice.title, advice.urgent].filter(Boolean).join('. ')
      )
      if (drafted !== undefined)
        answerPainDraft(db, drafted.turnId, payload.id, {
          sent: {
            area: payload.area,
            severity: payload.severity,
            changesMovement: payload.changesMovement,
          },
        })
      if (about !== undefined && 'checkInDay' in about) retellCheckIn(db)
      // The Proposal it drafts arrives with an Update.
      void updateNow(db)
      return { ...current, tried: true, sent }
    },
    drafted === undefined
      ? NEW_DRAFT
      : {
          ...NEW_DRAFT,
          area: drafted.draft.area,
          severity: drafted.draft.severity,
          changesMovement: drafted.draft.changesMovement,
        }
  )
  const change = (next: PainEdit) => startTransition(() => edit(next))

  if (draft.sent !== undefined)
    return <PainAnswer sent={draft.sent} from={from} />

  const problems = problemsOf(draft)
  return (
    <View testID="pain-form" className="gap-6">
      <View className="gap-1">
        {about === undefined ? null : (
          <Text variant="caption" tone="foreground">
            {about.words}
          </Text>
        )}
        <Text variant="title" accessibilityRole="header">
          Something hurts
        </Text>
        <Text variant="caption">
          {drafted === undefined
            ? 'Three taps. TrainWise asks where and how much, never what it is.'
            : 'Filled in from what you told the Coach. Change any answer, then tell TrainWise.'}
        </Text>
      </View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Where does it hurt?"
        className="gap-2"
      >
        <Text className="font-semibold">Where does it hurt?</Text>
        {problems.area === undefined ? null : (
          <FieldProblem message={problems.area} />
        )}
        <ChoiceGrid
          items={AREAS}
          columns={2}
          keyOf={(area) => area}
          render={(area) => (
            <Choice
              kind="radio"
              testID={`pain-area-${area}`}
              label={AREA_NAMES[area]}
              selected={draft.area === area}
              onPress={() => change({ area })}
            />
          )}
        />
      </View>
      <ChoiceList
        label="How much does it hurt?"
        choices={SEVERITY_CHOICES.map((choice) => ({
          ...choice,
          testID: `pain-severity-${choice.value}`,
        }))}
        value={draft.severity}
        onChange={(severity) => change({ severity })}
        problem={problems.severity}
      />
      <ChoiceList
        label="Does it change how you move?"
        choices={MOVEMENT_CHOICES}
        value={
          draft.changesMovement === undefined
            ? undefined
            : draft.changesMovement
              ? 'yes'
              : 'no'
        }
        onChange={(value) => change({ changesMovement: value === 'yes' })}
        problem={problems.changesMovement}
      />
      <Button
        testID="tell-trainwise"
        label="Tell TrainWise"
        onPress={() => change('send')}
      />
    </View>
  )
}

const readOutbox = (db: Database) => db.select().from(outbox).all()
export const readPainReports = (db: Database) =>
  db.select().from(painReports).all()
export const PAIN_REPORT_TABLES = [painReports]
const readUpdate = (db: Database) => db.select().from(updateState).get()
const OUTBOX_TABLES = [outbox]
const done = () => router.back()
const UPDATE_TABLES = [updateState]

/** Where the Proposal easing the coming days after the Pain Report `painId` stands. */
export const useComingDays = (painId: string): ComingDays => {
  const proposals = useLiveQuery(readProposals, PROPOSAL_TABLES)
  const sending = useLiveQuery(readOutbox, OUTBOX_TABLES)
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  const { current } = useLiveQuery(readSeasonPlans, SEASON_PLAN_TABLES)
  return comingDaysOf({
    painId,
    proposals,
    outbox: sending,
    failure: update?.failure ?? null,
    hasPlan: current !== undefined,
  })
}

/** What to do about the pain, worked out on the phone: stop and see a professional, marked, or how to ease off. */
export function PainAdviceCard({ advice }: { readonly advice: PainAdvice }) {
  return (
    <View
      testID={advice.stop ? 'pain-stop' : 'pain-ease'}
      className={`gap-2.5 rounded-2xl p-4 ${advice.stop ? 'bg-caution-soft' : 'bg-surface'}`}
    >
      <View className="flex-row items-start gap-2.5">
        {advice.stop ? (
          <Icon
            name="caution"
            size={20}
            line="title"
            colorClassName="accent-caution"
          />
        ) : null}
        <Text variant="title" accessibilityRole="header" className="flex-1">
          {advice.title}
        </Text>
      </View>
      <Text>{advice.body}</Text>
      {advice.urgent === undefined ? null : (
        <Text className="font-semibold">{advice.urgent}</Text>
      )}
      <Text>
        <Text className="font-semibold">Today </Text>
        {advice.today}
      </Text>
    </View>
  )
}

function PainAnswer({
  sent,
  from,
}: {
  readonly sent: PainReport
  readonly from: string
}) {
  const still = useReduceMotion()
  const reports = useLiveQuery(readPainReports, PAIN_REPORT_TABLES)
  const advice = painAdvice(sent, reports)
  const coming = useComingDays(sent.id)
  return (
    <Animated.View testID="pain-answer" style={fadeIn(still)} className="gap-5">
      <Text variant="caption">{advice.told}</Text>
      <PainAdviceCard advice={advice} />
      <View className="gap-2">
        <Text variant="heading" accessibilityRole="header">
          Your coming days
        </Text>
        <Waiting
          waiting={coming.state === 'waiting'}
          longer="This is taking longer than usual. The change shows on Home when it is ready."
          placeholder={
            <Placeholder label="Easing your coming days">
              <View className="gap-2 rounded-lg bg-surface p-3.5">
                <PlaceholderBlock className="h-3.5 w-2/3" />
                <PlaceholderBlock className="h-3.5 w-11/12" />
                <PlaceholderBlock className="h-3.5 w-1/2" />
              </View>
            </Placeholder>
          }
        >
          {coming.state === 'waiting' ? null : (
            <Text testID={`pain-coming-${coming.state.replaceAll(' ', '-')}`}>
              {COMING_DAYS_WORDS[coming.state]}
            </Text>
          )}
        </Waiting>
      </View>
      {coming.state === 'arrived' ? (
        <View className="gap-2">
          <Button
            testID="see-the-change"
            label="See the change"
            onPress={() =>
              router.replace({
                pathname: '/proposal/[id]',
                params: { id: coming.proposalId, from },
              })
            }
          />
          <Button
            testID="pain-done"
            variant="outline"
            label="Done"
            onPress={done}
          />
        </View>
      ) : (
        <Button testID="pain-done" label="Done" onPress={done} />
      )}
    </Animated.View>
  )
}
