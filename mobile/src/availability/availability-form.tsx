import type { Availability } from '@repo/contracts'
import { type ReactNode, startTransition, useActionState } from 'react'
import { AccessibilityInfo, View } from 'react-native'

import { startChange } from '@/subscription/start-change'
import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { availability as availabilityTable } from '@/db/schema'
import { formatHours } from '@/format/format'
import { saveChange } from '@/outbox/send'
import { Button } from '@/ui/button'
import { refused } from '@/ui/haptics'
import { Choice, ChoiceGrid } from '@/ui/choice'
import { Stacking } from '@/ui/stacking'
import { FieldProblem } from '@/ui/field-problem'
import { Stepper } from '@/ui/stepper'
import { SwitchRow } from '@/ui/switch-row'
import { Text } from '@/ui/text'

import {
  type AvailabilityEdit,
  DAY_NAMES,
  editAvailability,
  FEWEST_HOURS,
  MOST_HOURS,
  REFUSAL_WORDS,
  STARTING_AVAILABILITY,
  TIME_NAMES,
  TIMES_OF_DAY,
  WEEKDAYS,
  whyRefused,
  withMoreHours,
} from './rules'

const readAvailability = (db: Database): Availability | undefined => {
  const row = db.select().from(availabilityTable).get()
  return (
    row && {
      hoursPerWeek: row.hoursPerWeek,
      preferredDays: row.preferredDays,
      doubleDays: row.doubleDays,
      gymAccess: row.gymAccess,
    }
  )
}

const TABLES = [availabilityTable]

/** What the phone holds of when the Athlete can train, or undefined before they first say. */
export const useAvailability = (): Availability | undefined =>
  useLiveQuery(readAvailability, TABLES)

function Section({
  title,
  detail,
  children,
}: {
  readonly title: string
  readonly detail?: string
  readonly children: ReactNode
}) {
  return (
    <View className="gap-3">
      <View className="gap-1">
        <Text variant="heading">{title}</Text>
        {detail === undefined ? null : <Text variant="caption">{detail}</Text>}
      </View>
      {children}
    </View>
  )
}

interface AvailabilityFormProps {
  readonly saveLabel: string
  readonly onSaved: () => void
  /** Shown under the Save button once saved, such as a `SavedMark`. */
  readonly saved?: ReactNode
  /** Hours a week to start from on top of what was saved, as a what-if asked for. */
  readonly moreHours?: number
}

/**
 * Hours a week, the days and times of day that suit, the days with room for
 * two sessions, and the gym, saved as a whole with `setAvailability`.
 */
export function AvailabilityForm(props: AvailabilityFormProps) {
  const held = useAvailability()
  // Filled in before the first Update, the form starts again once what was saved arrives, so saving never overwrites it unseen.
  return (
    <AvailabilityFields
      key={held === undefined ? 'new' : 'held'}
      held={held}
      {...props}
    />
  )
}

function AvailabilityFields({
  held,
  saveLabel,
  onSaved,
  saved,
  moreHours = 0,
}: AvailabilityFormProps & { readonly held: Availability | undefined }) {
  const db = useDatabase()
  const [draft, edit] = useActionState(editAvailability, {
    availability: withMoreHours(held ?? STARTING_AVAILABILITY, moreHours),
    tried: false,
  })
  const change = (next: AvailabilityEdit) =>
    startChange(db, () => startTransition(() => edit(next)))
  const { availability } = draft
  const problem = whyRefused(availability)
  const timesOn = (day: string) =>
    availability.preferredDays.find((each) => each.day === day)?.times ?? []
  const picked = availability.preferredDays.map(({ day }) => day)

  const save = () => {
    if (problem !== undefined) {
      refused()
      AccessibilityInfo.announceForAccessibility(REFUSAL_WORDS[problem])
      change({ kind: 'tried' })
      return
    }
    saveChange(db, { name: 'setAvailability', payload: availability })
    onSaved()
  }

  return (
    <View className="gap-6">
      <Stepper
        testID="hours"
        label="Hours a week"
        value={formatHours(availability.hoursPerWeek)}
        canDecrease={availability.hoursPerWeek > FEWEST_HOURS}
        canIncrease={availability.hoursPerWeek < MOST_HOURS}
        onDecrease={() => change({ kind: 'hours', by: -1 })}
        onIncrease={() => change({ kind: 'hours', by: 1 })}
      />

      <Section
        title="Days and times"
        detail="Tap the times of day you can usually train."
      >
        <View className="gap-3">
          {WEEKDAYS.map((day) => (
            <Stacking key={day}>
              {(stacked) => (
                <View
                  accessibilityRole="list"
                  accessibilityLabel={DAY_NAMES[day]}
                  className={`gap-1.5 ${stacked ? '' : 'flex-row items-center'}`}
                >
                  <Text className={`font-medium ${stacked ? '' : 'w-24'}`}>
                    {DAY_NAMES[day]}
                  </Text>
                  <View className="flex-1">
                    <ChoiceGrid
                      items={TIMES_OF_DAY}
                      columns={3}
                      keyOf={(time) => time}
                      render={(time) => (
                        <Choice
                          testID={`${day}-${time}`}
                          kind="checkbox"
                          label={TIME_NAMES[time]}
                          accessibilityLabel={`${DAY_NAMES[day]} ${time}`}
                          selected={timesOn(day).includes(time)}
                          onPress={() => change({ kind: 'time', day, time })}
                        />
                      )}
                    />
                  </View>
                </View>
              )}
            </Stacking>
          ))}
        </View>
      </Section>

      <Section
        title="Room for two sessions"
        detail="Days you could train twice, such as a run in the morning and the gym in the evening."
      >
        {picked.length === 0 ? (
          <Text variant="caption">Pick a day above first.</Text>
        ) : (
          <ChoiceGrid
            items={picked}
            columns={3}
            keyOf={(day) => day}
            render={(day) => (
              <Choice
                testID={`double-${day}`}
                kind="checkbox"
                label={DAY_NAMES[day]}
                accessibilityLabel={`Two sessions on ${DAY_NAMES[day]}`}
                selected={availability.doubleDays.includes(day)}
                onPress={() => change({ kind: 'double', day })}
              />
            )}
          />
        )}
      </Section>

      <SwitchRow
        testID="gym"
        label="I can get to a gym"
        detail="So strength sessions can use weights and machines."
        value={availability.gymAccess}
        onChange={(on) => change({ kind: 'gym', on })}
      />

      <View className="gap-3">
        {/* Where Save was tapped, not beside the part that fixes it: at a large text size that part is screens away, and a problem shown there pushes Save off screen. */}
        {draft.tried && problem !== undefined ? (
          <FieldProblem message={REFUSAL_WORDS[problem]} />
        ) : null}
        <Button
          testID="save-availability"
          label={saveLabel}
          onPress={() => startChange(db, save)}
        />
        {saved}
      </View>
    </View>
  )
}
