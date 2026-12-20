import {
  Circle,
  Divider,
  HStack,
  Image,
  RoundedRectangle,
  Spacer,
  Text,
  VStack,
} from '@expo/ui/swift-ui'
import {
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  opacity,
  padding,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers'
import { createWidget, type WidgetEnvironment } from 'expo-widgets'

import { SIGNED_OUT, type TodayProps } from './widget-props'

/**
 * The Today widget: a smaller Home, on the home screen in two sizes and on
 * the Lock Screen. It draws the words the app wrote for the day and works
 * nothing out. It runs apart from the app, in the widget's own runtime,
 * which has no imports or module scope, so everything it needs lives inside.
 */
const TodayWidget = (props: TodayProps, env: WidgetEnvironment) => {
  'widget'
  // The Quiet tokens from packages/brand/src/quiet.css, in light and dark; a test keeps them equal.
  const dark = env.colorScheme === 'dark'
  const ink = {
    background: dark ? '#0f0f11' : '#ffffff',
    foreground: dark ? '#f4f4f5' : '#18181b',
    muted: dark ? '#a1a1aa' : '#5f5f67',
    border: dark ? '#2e2e34' : '#e4e4e7',
    positive: dark ? '#4ade80' : '#15803d',
    caution: dark ? '#fbbf24' : '#b45309',
    accent: dark ? '#8ab0ff' : '#1d4ed8',
    easy: dark ? '#26407a' : '#a9c1fb',
    running: dark ? '#6366f1' : '#2563eb',
    cycling: dark ? '#ea6a12' : '#ea580c',
    strength: dark ? '#059669' : '#10b981',
    mobility: dark ? '#a1a1aa' : '#5f5f67',
  }
  // Always the same link: the app opens today's Workout, or Home without one.
  const link = 'trainwise://today?from=widget'
  const family = env.widgetFamily ?? 'systemSmall'
  const sportInk = props.sport === undefined ? ink.muted : ink[props.sport]

  const words = (
    text: string,
    size: number,
    tone: keyof typeof ink,
    weight: 'regular' | 'semibold' | 'bold' = 'regular',
    lines = 1
  ) => (
    <Text
      modifiers={[
        font({ size, weight }),
        foregroundStyle(ink[tone]),
        lineLimit(lines),
      ]}
    >
      {text}
    </Text>
  )

  // The TrainWise mark's four bars, easy, hard, easy, hard, as packages/brand/src/logo draws them.
  const mark = (size: number) => (
    <HStack alignment="bottom" spacing={size * 0.2}>
      {[0.27, 0.67, 0.27, 0.67].map((height, at) => (
        <RoundedRectangle
          key={at}
          cornerRadius={size * 0.04}
          modifiers={[
            foregroundStyle(height < 0.5 ? ink.easy : ink.accent),
            frame({ width: size * 0.15, height: size * height }),
          ]}
        />
      ))}
    </HStack>
  )

  // Its steps as bars by intensity, as Home draws them: work in the Sport's colour, the rest muted.
  const strip = (width: number) => {
    const total = props.bars.reduce((sum, bar) => sum + bar.minutes, 0)
    const gap = 2
    const room = width - gap * (props.bars.length - 1)
    return (
      <HStack
        alignment="bottom"
        spacing={gap}
        modifiers={[padding({ top: 4 })]}
      >
        {props.bars.map((bar, at) => (
          <RoundedRectangle
            key={at}
            cornerRadius={2}
            modifiers={[
              foregroundStyle(bar.work ? sportInk : ink.muted),
              opacity(bar.work ? 1 : 0.4),
              frame({
                width: Math.max((room * bar.minutes) / total, 2),
                height: [5, 8, 12, 16, 20, 24][
                  Math.min(Math.max(bar.level, 1), 6) - 1
                ],
              }),
            ]}
          />
        ))}
      </HStack>
    )
  }

  const eyebrow = (size: number) =>
    props.kind === 'note' ? (
      <HStack spacing={6}>
        {mark(size + 3)}
        {props.eyebrow === ''
          ? null
          : words(props.eyebrow, size, 'foreground', 'semibold')}
      </HStack>
    ) : (
      <HStack spacing={6}>
        {props.sport === undefined ? null : (
          <Circle
            modifiers={[
              foregroundStyle(sportInk),
              frame({ width: 8, height: 8 }),
            ]}
          />
        )}
        {words(props.eyebrow, size, 'muted', 'semibold')}
      </HStack>
    )

  const result = (size: number) =>
    props.result === undefined ? null : (
      <HStack spacing={4}>
        <Image
          systemName={
            props.result.positive
              ? 'checkmark.circle.fill'
              : 'exclamationmark.circle.fill'
          }
          size={size}
          color={props.result.positive ? ink.positive : ink.caution}
        />
        {words(
          props.result.headline,
          size,
          props.result.positive ? 'positive' : 'caution',
          'semibold'
        )}
      </HStack>
    )

  const background = [
    frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }),
    widgetURL(link),
    containerBackground(ink.background, 'widget'),
  ]

  // The Lock Screen draws in one ink, so its hierarchy is weight and opacity only.
  if (family === 'accessoryRectangular') {
    const second =
      props.kind === 'note'
        ? props.title
        : props.kind === 'done'
          ? (props.result?.headline ?? props.line)
          : props.kind === 'rest'
            ? props.next === undefined
              ? props.line
              : `${props.next.when}: ${props.next.title}`
            : props.line
    const third =
      props.asOf ??
      (props.kind === 'planned'
        ? props.watch
        : props.kind === 'done'
          ? props.result?.time
          : undefined)
    return (
      <VStack
        alignment="leading"
        spacing={1}
        modifiers={[
          frame({ maxWidth: 10000, alignment: 'leading' }),
          widgetURL(link),
          containerBackground('clear', 'widget'),
        ]}
      >
        <Text modifiers={[font({ size: 15, weight: 'bold' }), lineLimit(1)]}>
          {props.kind === 'note' ? 'TrainWise' : props.title}
        </Text>
        <Text
          modifiers={[
            font({ size: 13, weight: 'medium' }),
            lineLimit(props.kind === 'note' ? 2 : 1),
          ]}
        >
          {second}
        </Text>
        {third === undefined ? null : (
          <Text modifiers={[font({ size: 13 }), opacity(0.7), lineLimit(1)]}>
            {third}
          </Text>
        )}
      </VStack>
    )
  }

  const medium = family === 'systemMedium'
  const asOf =
    props.asOf === undefined
      ? null
      : words(
          medium ? `${props.asOf}, open to refresh` : props.asOf,
          12,
          'muted'
        )

  // The next Workout, on the right of the medium size.
  const nextColumn =
    props.next === undefined ? null : (
      <VStack
        alignment="leading"
        spacing={2}
        modifiers={[frame({ width: 96, alignment: 'leading' })]}
      >
        {words(
          props.next.when === 'Tomorrow' ? 'Tomorrow' : props.next.when,
          12,
          'muted',
          'semibold'
        )}
        {words(props.next.title, 13, 'foreground', 'semibold', 2)}
        {props.next.minutes === undefined
          ? null
          : words(props.next.minutes, 12, 'muted')}
      </VStack>
    )

  if (props.kind === 'note')
    return (
      <VStack alignment="leading" spacing={4} modifiers={background}>
        {eyebrow(13)}
        <Spacer />
        {words(props.title, medium ? 17 : 15, 'foreground', 'bold', 2)}
        {words(props.line, 13, 'muted', 'regular', medium ? 2 : 3)}
      </VStack>
    )

  if (props.kind === 'rest')
    return (
      <VStack alignment="leading" spacing={3} modifiers={background}>
        {words(props.eyebrow, 13, 'muted', 'semibold')}
        {words(props.title, 17, 'foreground', 'bold')}
        {words(props.line, 13, 'muted', 'regular', medium ? 1 : 3)}
        <Spacer />
        {props.next === undefined ? null : medium ? (
          <VStack alignment="leading" spacing={3}>
            <Divider modifiers={[foregroundStyle(ink.border)]} />
            {words(
              `${props.next.when} · ${props.next.sport}`,
              12,
              'muted',
              'semibold'
            )}
            {words(
              [props.next.title, props.next.minutes]
                .filter((part) => part !== undefined)
                .join(' · '),
              13,
              'foreground',
              'semibold'
            )}
          </VStack>
        ) : (
          words(
            `${props.next.when} · ${props.next.title}`,
            12,
            'muted',
            'regular',
            2
          )
        )}
        {asOf}
      </VStack>
    )

  const time =
    props.kind === 'done'
      ? (props.result?.time ?? props.line)
      : medium && props.target !== undefined
        ? `${props.line} · ${props.target}`
        : props.line
  const today = (
    <VStack
      alignment="leading"
      spacing={3}
      modifiers={[
        frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }),
      ]}
    >
      {eyebrow(13)}
      {words(props.title, 17, 'foreground', 'bold', medium ? 1 : 2)}
      {result(13)}
      {words(time, 13, 'muted')}
      {medium && props.kind === 'done' && props.result?.compare
        ? words(props.result.compare, 12, 'muted')
        : null}
      {medium && props.kind === 'planned' && props.bars.length > 0
        ? strip(160)
        : null}
      <Spacer />
      {props.watch === undefined ? null : (
        <HStack spacing={4}>
          <Image systemName="applewatch" size={12} color={ink.positive} />
          {words(props.watch, 12, 'positive', 'semibold')}
        </HStack>
      )}
      {asOf}
    </VStack>
  )

  if (!medium)
    return (
      <VStack alignment="leading" modifiers={background}>
        {today}
      </VStack>
    )
  return (
    <HStack alignment="top" spacing={12} modifiers={background}>
      {today}
      {nextColumn === null ? null : (
        <Divider modifiers={[foregroundStyle(ink.border)]} />
      )}
      {nextColumn}
    </HStack>
  )
}

export default createWidget<TodayProps>('TodayWidget', TodayWidget, SIGNED_OUT)
