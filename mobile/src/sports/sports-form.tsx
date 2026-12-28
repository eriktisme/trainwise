import type { ChosenSport, StrengthFocus } from '@repo/contracts'
import { gte } from 'drizzle-orm'
import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { startChange } from '@/subscription/start-change'
import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import {
  activities,
  chosenSports as chosenSportsTable,
  goalEvents,
  importProgress,
} from '@/db/schema'
import { saveChange } from '@/outbox/send'
import { Button } from '@/ui/button'
import { CheckList } from '@/ui/check-list'
import { ChoiceList } from '@/ui/choice-list'
import { FieldProblem } from '@/ui/field-problem'
import { SPORT_FILLS, sportLabel } from '@/ui/sport'
import { LoadingState } from '@/ui/states'

import {
  ENDURANCE,
  prefilled,
  REFUSAL_WORDS,
  toggled,
  whyRefused,
} from './rules'

const readChosenSports = (db: Database): ChosenSport[] | undefined =>
  db.select().from(chosenSportsTable).get()?.sports

const CHOSEN_TABLES = [chosenSportsTable]

/** What the phone holds of the Sports the Athlete chose, or undefined before they first say. */
export const useChosenSports = (): ChosenSport[] | undefined =>
  useLiveQuery(readChosenSports, CHOSEN_TABLES)

const readStrengthFocus = (db: Database): StrengthFocus =>
  db.select().from(chosenSportsTable).get()?.strengthFocus ?? 'lower body'

const FOCUS_CHOICES = [
  {
    value: 'lower body',
    title: 'Lower body',
    detail: 'Legs and core, for running and cycling.',
    testID: 'strength-focus-lower-body',
  },
  {
    value: 'full body',
    title: 'Full body',
    detail: 'Adds a push, a pull and a press for your upper body.',
    testID: 'strength-focus-full-body',
  },
] as const

// Slightly more than the twelve weeks the rule reads, so a clock a little off loses nothing.
const RECENT_MS = 90 * 24 * 60 * 60 * 1000

interface Guess {
  /** True while the Import has brought nothing yet, so there is nothing to guess from. */
  readonly arriving: boolean
  readonly sports: ChosenSport[]
}

const readGuess = (db: Database): Guess => {
  const now = new Date()
  const progress = db.select().from(importProgress).get()
  const anyActivity = db.select({ id: activities.id }).from(activities).get()
  return {
    arriving: progress?.status === 'running' && anyActivity === undefined,
    sports: prefilled({
      activities: db
        .select({ sport: activities.sport, startedAt: activities.startedAt })
        .from(activities)
        .where(gte(activities.startedAt, new Date(now.getTime() - RECENT_MS)))
        .all(),
      goalEvents: db
        .select({ sport: goalEvents.sport, date: goalEvents.date })
        .from(goalEvents)
        .all(),
      now,
    }),
  }
}

const GUESS_TABLES = [activities, goalEvents, importProgress]

const SPORT_CHOICES = (sports: readonly ChosenSport[]) =>
  sports.map((sport) => ({
    value: sport,
    title: sportLabel[sport],
    testID: `sport-${sport}`,
    dot: SPORT_FILLS[sport],
  }))

interface SportsFormProps {
  readonly saveLabel: string
  readonly onSaved: () => void
}

/**
 * Run, Ride, strength and mobility, ticked or not, saved as a whole with
 * `chooseSports`. Before the Athlete has chosen, it starts from what they
 * trained lately, once the Import has brought some of it.
 */
export function SportsForm(props: SportsFormProps) {
  const held = useChosenSports()
  const focus = useLiveQuery(readStrengthFocus, CHOSEN_TABLES)
  const guess = useLiveQuery(readGuess, GUESS_TABLES)
  const waiting = held === undefined && guess.arriving
  // Starts again once what was saved, or the first history, arrives, so the ticks never miss it.
  const basis = held !== undefined ? 'held' : waiting ? 'arriving' : 'guess'
  return (
    <View className="flex-1 gap-4">
      {waiting ? (
        <LoadingState label="Looking at what you trained in Intervals.icu" />
      ) : null}
      <SportsFields
        key={basis}
        start={held ?? (waiting ? [] : guess.sports)}
        startFocus={focus}
        {...props}
      />
    </View>
  )
}

interface Draft {
  readonly sports: ChosenSport[]
  readonly focus: StrengthFocus
  readonly tried: boolean
}

type Edit =
  | { readonly kind: 'toggle'; readonly sport: ChosenSport }
  | { readonly kind: 'focus'; readonly focus: StrengthFocus }
  | { readonly kind: 'tried' }

const edit = (draft: Draft, change: Edit): Draft => {
  if (change.kind === 'tried') return { ...draft, tried: true }
  if (change.kind === 'focus') return { ...draft, focus: change.focus }
  return { ...draft, sports: toggled(draft.sports, change.sport) }
}

function SportsFields({
  start,
  startFocus,
  saveLabel,
  onSaved,
}: SportsFormProps & {
  readonly start: ChosenSport[]
  readonly startFocus: StrengthFocus
}) {
  const db = useDatabase()
  const [draft, change] = useActionState(edit, {
    sports: start,
    focus: startFocus,
    tried: false,
  })
  const act = (next: Edit) =>
    startChange(db, () => startTransition(() => change(next)))
  const problem = whyRefused(draft.sports)

  const save = () => {
    if (problem !== undefined) {
      act({ kind: 'tried' })
      return
    }
    saveChange(db, {
      name: 'chooseSports',
      payload: { sports: draft.sports, strengthFocus: draft.focus },
    })
    onSaved()
  }

  return (
    <View className="flex-1 gap-6">
      <View className="gap-4">
        <CheckList
          label="Endurance"
          choices={SPORT_CHOICES(ENDURANCE)}
          values={draft.sports}
          onToggle={(sport) => act({ kind: 'toggle', sport })}
        />
        <CheckList
          label="Alongside them"
          choices={SPORT_CHOICES(['strength', 'mobility'])}
          values={draft.sports}
          onToggle={(sport) => act({ kind: 'toggle', sport })}
        />
        {draft.sports.includes('strength') ? (
          <ChoiceList
            label="Strength focus"
            choices={FOCUS_CHOICES}
            value={draft.focus}
            onChange={(focus) => act({ kind: 'focus', focus })}
          />
        ) : null}
        {draft.tried && problem !== undefined ? (
          <FieldProblem message={REFUSAL_WORDS[problem]} />
        ) : null}
      </View>
      <View className="mt-auto">
        <Button
          testID="save-sports"
          label={saveLabel}
          onPress={() => startChange(db, save)}
        />
      </View>
    </View>
  )
}
