import type { BestEffort, PowerCurvePoint, Sport } from '@repo/contracts'
import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { saveChange } from '@/outbox/send'
import { Button } from '@/ui/button'
import { Stacking } from '@/ui/stacking'
import { Text } from '@/ui/text'

import { bestLine, type HideableEffort } from './bests'

/** The Activity as hiding needs it. */
interface HidingActivity {
  readonly id: string
  readonly sport: Sport
  readonly bestEfforts: readonly BestEffort[] | null
  readonly powerCurve: readonly PowerCurvePoint[] | null
  readonly bestsHidden: boolean
  readonly hiddenEfforts: readonly number[]
}

const capitalised = (line: string) =>
  line.charAt(0).toUpperCase() + line.slice(1)

/**
 * A quiet way to keep a false best, such as a GPS glitch, out of Bests, and
 * to bring it back from the same place: each of the Activity's bests on its
 * own, or all of its efforts at once. Nothing else about it changes.
 */
export function HideFromBests({
  activity,
  efforts,
}: {
  readonly activity: HidingActivity
  /** Its efforts worth hiding one by one, as `hideableEfforts` finds them. */
  readonly efforts: readonly HideableEffort[]
}) {
  const db = useDatabase()
  const { id, sport, bestEfforts, powerCurve, bestsHidden, hiddenEfforts } =
    activity
  const measured =
    sport === 'running' ? bestEfforts : sport === 'cycling' ? powerCurve : null
  // Only a run or ride with an effort has anything to hide, while one hidden can always be shown again.
  if (
    !bestsHidden &&
    hiddenEfforts.length === 0 &&
    (measured === null || measured.length === 0)
  )
    return null
  const hide = (hidden: boolean, measure?: number) =>
    saveChange(db, {
      name: 'hideBests',
      payload:
        measure === undefined
          ? { activityId: id, hidden }
          : { activityId: id, hidden, measure },
    })
  return (
    <View testID="hide-from-bests" className="gap-2">
      <Text variant="caption">
        {bestsHidden
          ? 'Hidden from your Bests. Your plan and the Coach still count the Activity.'
          : 'Does a best from this Activity look wrong, such as from a GPS glitch? Hide it from your Bests, and your next best counts instead. Your plan and the Coach still count the Activity.'}
      </Text>
      {efforts.length === 0 ? null : (
        <View testID="hideable-efforts">
          {efforts.map((effort, index) => (
            <EffortRow
              key={effort.measure}
              effort={effort}
              last={index === efforts.length - 1}
              onPress={() => hide(!effort.hidden, effort.measure)}
            />
          ))}
        </View>
      )}
      <Button
        testID={bestsHidden ? 'show-in-bests' : 'hide-from-bests-button'}
        variant="plain"
        label={
          bestsHidden
            ? 'Show in Bests'
            : efforts.length === 0
              ? 'Hide from Bests'
              : 'Hide all from Bests'
        }
        hint={
          bestsHidden
            ? 'Counts its efforts in your Bests again.'
            : 'Leaves all its efforts out of your Bests.'
        }
        onPress={() => hide(!bestsHidden)}
      />
    </View>
  )
}

function EffortRow({
  effort,
  last,
  onPress,
}: {
  readonly effort: HideableEffort
  readonly last: boolean
  readonly onPress: () => unknown
}) {
  const { sport, measure, value, hidden } = effort
  const said = bestLine(sport, measure, {
    activityId: '',
    at: new Date(0),
    value,
  })
  const line = capitalised(said)
  const testID = `${hidden ? 'show' : 'hide'}-best-${sport}-${measure}`
  return (
    <Stacking>
      {(stacked) => (
        <View
          className={`min-h-11 gap-x-3 py-1 ${stacked ? '' : 'flex-row items-center'} ${last ? '' : 'border-b border-border'}`}
        >
          <View className="flex-1 gap-0.5">
            <Text
              className="font-medium tabular-nums"
              tone={hidden ? 'muted' : undefined}
            >
              {line}
            </Text>
            <Text variant="caption">
              {hidden ? 'Hidden from your Bests' : 'In your Bests'}
            </Text>
          </View>
          <Button
            testID={testID}
            variant="plain"
            label={hidden ? 'Show' : 'Hide'}
            hint={
              hidden
                ? `Counts your ${said} in your Bests again.`
                : `Leaves your ${said} out of your Bests.`
            }
            onPress={onPress}
          />
        </View>
      )}
    </Stacking>
  )
}
