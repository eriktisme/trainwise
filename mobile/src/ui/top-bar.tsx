import type { ReactNode } from 'react'
import { type LayoutChangeEvent, Text as NativeText, View } from 'react-native'
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated'

/** The bar's height, as iOS draws a navigation bar. */
export const BAR_HEIGHT = 44
// How far the scroll goes while the small title fades in, so it follows the finger rather than snapping.
const FADE_DISTANCE = 12

/**
 * Where a screen's large title ends, for its `TopBar`, which `onTitleLayout`
 * tells it when the title is a direct child of the scrolling content.
 */
export const useTitleBottom = () => {
  // Far past any scroll until the title is laid out, so the small title never shows early; finite, as interpolate needs.
  const titleBottom = useSharedValue(1e6)
  const onTitleLayout = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    titleBottom.value = layout.y + layout.height
  }
  return { titleBottom, onTitleLayout }
}

/**
 * The bar pinned over a scrolling screen, as iOS keeps its navigation bar:
 * the link back and an action stay in reach, and the title shows small once
 * the large one scrolls under it. With no link back, as on a tab, the bar
 * lies over the top of the content and shows only once the title is gone.
 */
export function TopBar({
  title,
  offset,
  titleBottom,
  back,
  action,
}: {
  readonly title: string
  readonly offset: SharedValue<number>
  readonly titleBottom: SharedValue<number>
  readonly back?: ReactNode
  readonly action?: ReactNode
}) {
  const pinned = back !== undefined || action !== undefined
  // A bar over the content hides the title sooner, by its own height.
  const covered = pinned ? 0 : BAR_HEIGHT
  const titleShown = useAnimatedStyle(() => ({
    opacity: interpolate(
      offset.value,
      [
        titleBottom.value - covered - FADE_DISTANCE,
        titleBottom.value - covered,
      ],
      [0, 1],
      Extrapolation.CLAMP
    ),
  }))
  // The line under a pinned bar shows as soon as anything slides under it.
  const lineShown = useAnimatedStyle(() => ({
    opacity: interpolate(offset.value, [0, 8], [0, 1], Extrapolation.CLAMP),
  }))
  const small = (
    <View
      className="max-w-1/2 items-center px-2"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <NativeText
        numberOfLines={1}
        // As iOS keeps its bar's title near its size at every text size.
        maxFontSizeMultiplier={1.5}
        className="font-sans text-base font-semibold text-foreground"
      >
        {title}
      </NativeText>
    </View>
  )

  if (!pinned)
    return (
      <Animated.View
        pointerEvents="none"
        style={[{ height: BAR_HEIGHT }, titleShown]}
        className="absolute inset-x-0 top-0 z-10 items-center justify-center border-b border-border bg-background"
      >
        {small}
      </Animated.View>
    )

  return (
    <View
      style={{ minHeight: BAR_HEIGHT }}
      className="z-10 flex-row items-center bg-background px-4"
    >
      <View className="flex-1 flex-row items-center">{back}</View>
      <Animated.View style={titleShown}>{small}</Animated.View>
      <View className="flex-1 flex-row items-center justify-end">{action}</View>
      <Animated.View
        style={lineShown}
        className="absolute inset-x-0 bottom-0 h-px bg-border"
      />
    </View>
  )
}
