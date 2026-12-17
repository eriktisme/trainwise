import type { BestEffort, PowerCurvePoint, Sport } from '@repo/contracts'
import { View } from 'react-native'

import { useDatabase } from '@/db/context'
import { saveChange } from '@/outbox/send'
import { Button } from '@/ui/button'
import { Text } from '@/ui/text'

/** The Activity as hiding needs it. */
interface HidingActivity {
  readonly id: string
  readonly sport: Sport
  readonly bestEfforts: readonly BestEffort[] | null
  readonly powerCurve: readonly PowerCurvePoint[] | null
  readonly bestsHidden: boolean
}

/**
 * A quiet way to keep a false best, such as a GPS glitch, out of Bests, and
 * to bring it back from the same place. It hides every effort of the
 * Activity; nothing else about it changes.
 */
export function HideFromBests({
  activity,
}: {
  readonly activity: HidingActivity
}) {
  const db = useDatabase()
  const { id, sport, bestEfforts, powerCurve, bestsHidden } = activity
  const efforts =
    sport === 'running' ? bestEfforts : sport === 'cycling' ? powerCurve : null
  // Only a run or ride with an effort has anything to hide, while one hidden can always be shown again.
  if (!bestsHidden && (efforts === null || efforts.length === 0)) return null
  const hide = (hidden: boolean) =>
    saveChange(db, {
      name: 'hideBests',
      payload: { activityId: id, hidden },
    })
  return (
    <View testID="hide-from-bests" className="gap-0.5">
      <Text variant="caption">
        {bestsHidden
          ? 'Hidden from your Bests. Your plan and the Coach still count the Activity.'
          : 'Does a best from this Activity look wrong, such as from a GPS glitch? Hide it from your Bests. Your plan and the Coach still count the Activity.'}
      </Text>
      <Button
        testID={bestsHidden ? 'show-in-bests' : 'hide-from-bests-button'}
        variant="plain"
        label={bestsHidden ? 'Show in Bests' : 'Hide from Bests'}
        hint={
          bestsHidden
            ? 'Counts its efforts in your Bests again.'
            : 'Leaves its efforts out of your Bests.'
        }
        onPress={() => hide(!bestsHidden)}
      />
    </View>
  )
}
