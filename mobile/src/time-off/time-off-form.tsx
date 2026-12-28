import { startTransition, useActionState } from 'react'
import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { startChange } from '@/subscription/start-change'
import { formatDate } from '@/format/format'
import { Button } from '@/ui/button'
import { Choice, ChoiceGrid } from '@/ui/choice'
import { DateField } from '@/ui/date-field'
import { ChoiceList } from '@/ui/choice-list'
import { FieldProblem } from '@/ui/field-problem'
import { SwitchRow } from '@/ui/switch-row'
import { Text } from '@/ui/text'

import { useChosenSports } from '@/sports/sports-form'

import { previewOf } from './preview'
import { useToday } from './today'
import {
  dateOf,
  dayOf,
  type DraftProblem,
  editTimeOff,
  isMedical,
  LIMIT_NAMES,
  LIMITS,
  PROBLEM_WORDS,
  SPORT_NAMES,
  sportsToOffer,
  type TimeOffDraft,
  type TimeOffEdit,
  TYPE_NAMES,
  TYPES,
  whyRefused,
} from './rules'

type DateName = 'starts' | 'ends'

const LIMIT_CHOICES = LIMITS.map((limit) => ({
  value: limit ?? ('none' as const),
  title: LIMIT_NAMES[limit ?? 'none'],
  testID: `limit-${limit ?? 'none'}`,
}))

// Which field each problem is shown beside; a rule no field breaks on its own shows by the kind.
const WHERE: Readonly<
  Record<DraftProblem, 'kind' | 'starts' | 'ends' | 'limits'>
> = {
  'no type': 'kind',
  'no limits chosen': 'limits',
  'out of range': 'starts',
  'ends before start': 'ends',
  'restriction needs medical type': 'kind',
  'until cleared needs medical type': 'kind',
  'ease back in needs busy': 'kind',
  'still possible needs non-medical type': 'kind',
  'ends later': 'ends',
  'not found': 'kind',
  'already exists': 'kind',
}

// The contract's bounds, so the calendar never offers a day TrainWise refuses.
const EARLIEST = new Date(2000, 0, 1)
const LATEST = new Date(2999, 11, 31)

/**
 * The kind of time off, its days or "until cleared", and for an illness,
 * injury or surgery what the doctor allows, with what the plan will do.
 * It asks for dates and limits, never a diagnosis.
 */
export function TimeOffForm({
  initial,
  saveLabel,
  onSave,
}: {
  readonly initial: TimeOffDraft
  readonly saveLabel: string
  /** Called with a draft that passed every rule. */
  readonly onSave: (
    draft: TimeOffDraft & { readonly type: NonNullable<TimeOffDraft['type']> }
  ) => void
}) {
  const [draft, edit] = useActionState(editTimeOff, initial)
  // One calendar open at a time; tapping its field again closes it.
  const [opened, open] = useActionState(
    (current: DateName | null, next: DateName) =>
      current === next ? null : next,
    null
  )
  const today = useToday()
  const chosen = useChosenSports()
  const db = useDatabase()
  const change = (next: TimeOffEdit) =>
    startChange(db, () => startTransition(() => edit(next)))
  const toggle = (name: DateName) =>
    startChange(db, () => startTransition(() => open(name)))
  const problem = whyRefused(draft)
  const medical = draft.type !== null && isMedical(draft.type)
  const offered = sportsToOffer(chosen, draft.stillPossible)
  // Shown once there is a type and, for an illness, injury or surgery, its limits.
  const preview =
    draft.type === null || draft.restriction === undefined
      ? undefined
      : previewOf(
          { ...draft, type: draft.type, restriction: draft.restriction },
          dateOf(today),
          offered
        )

  // Each problem shows beside the field that fixes it, once Save has been tried.
  const shown =
    draft.tried && problem !== undefined ? WHERE[problem] : undefined

  const save = () => {
    const { type } = draft
    if (problem !== undefined || type === null) {
      change({ kind: 'tried' })
      return
    }
    onSave({ ...draft, type })
  }

  return (
    <View className="gap-6">
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="What kind"
        className="gap-3"
      >
        <Text variant="heading">What kind</Text>
        {shown === 'kind' && problem !== undefined ? (
          <FieldProblem message={PROBLEM_WORDS[problem]} />
        ) : null}
        {/* Four a row, so the kinds that are not medical share the first and the medical ones the second. */}
        <ChoiceGrid
          items={TYPES}
          columns={4}
          keyOf={(type) => type}
          render={(type) => (
            <Choice
              testID={`type-${type}`}
              kind="radio"
              label={TYPE_NAMES[type]}
              selected={draft.type === type}
              onPress={() => change({ kind: 'type', type })}
            />
          )}
        />
      </View>

      <View className="gap-3">
        <Text variant="heading">When</Text>
        <DateField
          testID="starts-on"
          label="From"
          value={dateOf(draft.startsOn)}
          valueText={formatDate(dateOf(draft.startsOn))}
          initial={dateOf(draft.startsOn)}
          open={opened === 'starts'}
          onToggle={() => toggle('starts')}
          minimumDate={EARLIEST}
          maximumDate={LATEST}
          onChange={(on) => change({ kind: 'starts', on: dayOf(on) })}
          problem={
            shown === 'starts' && problem !== undefined
              ? PROBLEM_WORDS[problem]
              : undefined
          }
        />
        {medical ? (
          <SwitchRow
            testID="until-cleared"
            label="Until I'm cleared"
            detail="For when you don't know the last day yet."
            value={draft.endsOn === null}
            onChange={(on) => change({ kind: 'until cleared', on })}
          />
        ) : null}
        {draft.endsOn === null ? null : (
          <DateField
            testID="ends-on"
            label="Until"
            value={dateOf(draft.endsOn)}
            valueText={formatDate(dateOf(draft.endsOn))}
            initial={dateOf(draft.endsOn)}
            open={opened === 'ends'}
            onToggle={() => toggle('ends')}
            minimumDate={dateOf(draft.startsOn)}
            maximumDate={LATEST}
            onChange={(on) => change({ kind: 'ends', on: dayOf(on) })}
            problem={
              shown === 'ends' && problem !== undefined
                ? PROBLEM_WORDS[problem]
                : undefined
            }
          />
        )}
        {draft.type === 'busy' ? (
          <SwitchRow
            testID="ease-back"
            label="Ease back in afterwards"
            detail="After 3 days or more, your first days back are easy."
            value={draft.easeBack}
            onChange={(on) => change({ kind: 'ease back', on })}
          />
        ) : null}
      </View>

      {draft.type === null || medical || offered.length === 0 ? null : (
        <View accessibilityLabel="What you can still do" className="gap-3">
          <View className="gap-1">
            <Text variant="heading">What you can still do</Text>
            <Text variant="caption">
              {offered.length > 1
                ? 'Strength stays as planned. Pick neither for no training.'
                : 'Strength stays as planned. Leave it unpicked for no training.'}
            </Text>
          </View>
          <ChoiceGrid
            items={offered}
            columns={2}
            keyOf={(sport) => sport}
            render={(sport) => (
              <Choice
                testID={`still-possible-${sport}`}
                kind="checkbox"
                label={SPORT_NAMES[sport]}
                selected={draft.stillPossible.includes(sport)}
                onPress={() =>
                  change({
                    kind: 'still possible',
                    sport,
                    on: !draft.stillPossible.includes(sport),
                  })
                }
              />
            )}
          />
        </View>
      )}

      {medical ? (
        <ChoiceList
          label="What your doctor allows"
          choices={LIMIT_CHOICES}
          value={
            draft.restriction === undefined
              ? undefined
              : (draft.restriction ?? 'none')
          }
          onChange={(limit) =>
            change({
              kind: 'restriction',
              restriction: limit === 'none' ? null : limit,
            })
          }
          problem={
            shown === 'limits' && problem !== undefined
              ? PROBLEM_WORDS[problem]
              : undefined
          }
        />
      ) : null}

      {preview === undefined ? null : (
        <View
          testID="time-off-preview"
          accessible
          accessibilityLabel={`What your plan will do. ${preview.join(' ')}`}
          className="gap-1.5 rounded-xl bg-surface px-3.5 py-3"
        >
          <Text className="font-semibold">What your plan will do</Text>
          <Text variant="caption">{preview.join(' ')}</Text>
        </View>
      )}

      <View className="gap-2">
        <Button
          testID="save-time-off"
          label={saveLabel}
          onPress={() => startChange(db, save)}
        />
        <Text variant="caption">
          TrainWise keeps only the dates and limits, never a diagnosis. You
          don't need to say why.
        </Text>
      </View>
    </View>
  )
}
