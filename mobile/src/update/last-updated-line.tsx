import { View } from 'react-native'
import Animated from 'react-native-reanimated'

import { CANNOT_REACH_CHANGES_KEPT } from '@/api/no-answer'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { outbox, updateState } from '@/db/schema'
import { readOutbox } from '@/outbox/outbox'
import { Icon } from '@/ui/icon'
import { fadeIn, fadeTo, useReduceMotion } from '@/ui/motion'
import { Text } from '@/ui/text'
import { useWaitStage } from '@/ui/use-wait-stage'

import { statusLineOf } from './last-updated'

// Described when either changes: an Update does each time the app comes to the front, and every change the Athlete saves.
const readLine = (db: Database) => {
  const { waiting, stuck } = readOutbox(db)
  // A stuck change has its own card, so the line does not claim to be saving.
  const saving = stuck === null ? waiting : 0
  return { state: db.select().from(updateState).get(), saving }
}

const TABLES = [updateState, outbox]

/**
 * No answer or an Update that failed, in the caution colour, on a line of its
 * own that fades in, since it lasts and the Athlete needs it; nothing while
 * all is well. Home says why TrainWise cannot be reached in its content, so
 * `onHome` leaves that out here.
 */
export function ProblemLine({
  className,
  onHome = false,
}: {
  readonly className?: string
  readonly onHome?: boolean
}) {
  const { state } = useLiveQuery(readLine, TABLES)
  const still = useReduceMotion()
  const status = statusLineOf(state)
  if (status === undefined) return null
  if (onHome && state?.failure === 'unreachable') return null
  return (
    <Animated.View
      style={fadeIn(still)}
      className={`flex-row items-start gap-1.5 ${className ?? ''}`}
    >
      <Icon
        name="offline"
        size={14}
        line="caption"
        colorClassName="accent-caution"
      />
      <Text
        testID="last-updated"
        variant="caption"
        tone="caution"
        className="flex-1"
      >
        {status.line}
      </Text>
    </Animated.View>
  )
}

/**
 * That TrainWise cannot be reached, in whole, on Home and the Connections'
 * screens: it scrolls with the content, as three lines pinned under the bar
 * would cover it at the largest text sizes. Before the first Update, today's
 * plan says it on Home instead.
 */
export function CannotReachNotice({
  className,
}: {
  readonly className?: string
}) {
  const { state } = useLiveQuery(readLine, TABLES)
  const still = useReduceMotion()
  if (state?.failure !== 'unreachable' || state.updatedAt === null) return null
  return (
    <Animated.View
      style={fadeIn(still)}
      className={`flex-row items-start gap-1.5 ${className ?? ''}`}
    >
      <Icon
        name="offline"
        size={14}
        line="caption"
        colorClassName="accent-caution"
      />
      <Text
        testID="cannot-reach"
        variant="caption"
        tone="caution"
        className="flex-1"
      >
        {CANNOT_REACH_CHANGES_KEPT}
      </Text>
    </Animated.View>
  )
}

/**
 * Changes still saving, once that wait shows, in a pill that fades in over
 * the content and out again, at its end, clear of the title at its start,
 * so it never moves what is under it. Place it
 * with `className`, such as `top-full` under a bar; it takes no space.
 */
export function SavingLine({ className }: { readonly className: string }) {
  const { state, saving } = useLiveQuery(readLine, TABLES)
  const stage = useWaitStage(saving > 0)
  const still = useReduceMotion()
  const status = statusLineOf(state, { count: saving, stage })
  const shown = status !== undefined && !status.problem
  // Kept in place while it fades out, with the words it had.
  const words = statusLineOf(undefined, { count: saving, stage: 'shown' })?.line
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      style={fadeTo(shown, still)}
      className={`absolute inset-x-0 items-end px-4 ${className}`}
    >
      <View className="rounded-full border border-border bg-surface px-3 py-1.5">
        <Text
          testID={shown ? 'saving' : undefined}
          variant="caption"
          // Near its size at every text size, as iOS keeps a bar's own words, so it stays one short line over what lies under it.
          maxFontSizeMultiplier={1.3}
        >
          {words}
        </Text>
      </View>
    </Animated.View>
  )
}

/**
 * What is wrong with a screen's data or on its way, only when there is
 * something: a problem on its own line, or changes still saving in a pill
 * over the top of the content. Every screen that shows the Athlete's data
 * puts it at the top.
 */
export function LastUpdatedLine({
  className,
}: {
  readonly className?: string
}) {
  return (
    <>
      <ProblemLine className={className} />
      <SavingLine className="top-0" />
    </>
  )
}
