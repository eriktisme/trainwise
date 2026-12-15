import { type ReactNode, useRef } from 'react'
import { Pressable, Text as NativeText, View } from 'react-native'
import Swipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable'

import { Icon, type IconName } from './icon'
import type { RowAction } from './row-actions'

/** A button a swipe uncovers, which says what it does in words beside its icon. */
export interface SwipeAction extends RowAction {
  readonly icon: IconName
  /** Accent for the usual action, muted for putting something aside; a destructive one is red. */
  readonly tone?: 'accent' | 'muted'
  readonly testID?: string
}

const TONES = {
  accent: {
    box: 'bg-accent',
    words: 'text-accent-foreground',
    mark: 'accent-accent-foreground',
  },
  muted: {
    box: 'bg-muted',
    words: 'text-background',
    mark: 'accent-background',
  },
  danger: {
    box: 'bg-danger',
    words: 'text-background',
    mark: 'accent-background',
  },
} as const

const toneOf = ({ destructive, tone }: SwipeAction) =>
  TONES[destructive === true ? 'danger' : (tone ?? 'accent')]

function Actions({
  actions,
  close,
}: {
  readonly actions: readonly SwipeAction[]
  readonly close: () => void
}) {
  return (
    <View className="flex-row">
      {actions.map((action) => {
        const { box, words, mark } = toneOf(action)
        return (
          <Pressable
            key={action.label}
            testID={action.testID}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() => {
              close()
              action.onPress()
            }}
            className={`w-22 items-center justify-center gap-1 px-1 active:opacity-80 ${box}`}
          >
            <Icon
              name={action.icon}
              size={20}
              most={1.5}
              colorClassName={mark}
            />
            <NativeText
              // As iOS keeps a swipe action's words near their size, so they fit its fixed width.
              maxFontSizeMultiplier={1.3}
              className={`text-center font-sans text-sm font-semibold ${words}`}
            >
              {action.label}
            </NativeText>
          </Pressable>
        )
      })}
    </View>
  )
}

/**
 * A row that slides aside to uncover actions, as a phone's mail and message
 * lists do: a swipe right uncovers `leading`, a swipe left `trailing`. The
 * row reaches the screen's edges, so its content keeps the screen's margin.
 * Offer the same actions on the row itself too, such as ListRow's `actions`,
 * since a swipe shows nothing until someone knows to try it.
 */
export function SwipeRow({
  children,
  leading = [],
  trailing = [],
}: {
  readonly children: ReactNode
  readonly leading?: readonly SwipeAction[]
  readonly trailing?: readonly SwipeAction[]
}) {
  const swipeable = useRef<SwipeableMethods>(null)
  const close = () => swipeable.current?.close()
  return (
    <Swipeable
      ref={swipeable}
      // The row follows the finger and opens past a short drag, as iOS Mail does, so two actions do not need a swipe half the screen wide.
      friction={1}
      leftThreshold={40}
      rightThreshold={40}
      overshootLeft={false}
      overshootRight={false}
      containerStyle={{ marginHorizontal: -16 }}
      renderLeftActions={
        leading.length === 0
          ? undefined
          : () => <Actions actions={leading} close={close} />
      }
      renderRightActions={
        trailing.length === 0
          ? undefined
          : () => <Actions actions={trailing} close={close} />
      }
    >
      <View className="bg-background px-4">{children}</View>
    </Swipeable>
  )
}
