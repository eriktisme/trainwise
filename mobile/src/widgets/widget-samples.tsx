import { View } from 'react-native'

import { Button } from '@/ui/button'
import { Text } from '@/ui/text'

import TodayWidget from './today-widget'
import { SIGNED_OUT, type TodayProps } from './widget-props'

const THRESHOLD = [
  { minutes: 12, level: 2, work: false },
  ...Array.from({ length: 4 }, (_, at) => [
    { minutes: 8, level: 5, work: true },
    ...(at < 3 ? [{ minutes: 2, level: 1, work: false }] : []),
  ]).flat(),
  { minutes: 5, level: 1, work: false },
]

const NEXT = {
  when: 'Thu',
  sport: 'Ride',
  title: 'Endurance ride',
  minutes: '1 h 30',
} as const

/** One Today widget of each kind, as the app writes them, to put on this phone's home screen and Lock Screen. */
const SAMPLES: readonly {
  readonly name: string
  readonly props: TodayProps
}[] = [
  {
    name: 'Planned',
    props: {
      kind: 'planned',
      sport: 'running',
      eyebrow: 'Today · Run',
      title: 'Threshold intervals',
      line: '55 min · 4 × 8 min',
      target: 'Z4',
      watch: 'On your watch',
      bars: THRESHOLD,
      next: NEXT,
    },
  },
  {
    name: 'Rest day',
    props: {
      kind: 'rest',
      eyebrow: 'Today',
      title: 'Rest day',
      line: 'Rest is when your body absorbs the training.',
      bars: [],
      next: { ...NEXT, when: 'Tomorrow' },
    },
  },
  {
    name: 'Done',
    props: {
      kind: 'done',
      sport: 'running',
      eyebrow: 'Today · Run',
      title: 'Threshold intervals',
      line: '55 min · 4 × 8 min',
      target: 'Z4',
      bars: THRESHOLD,
      result: {
        headline: 'Done as planned',
        positive: true,
        time: '56 min of 55 min',
        compare: '4 of 4 blocks on pace · load 68 of 65',
      },
      next: { ...NEXT, when: 'Tomorrow' },
    },
  },
  {
    name: 'Old, with a long name',
    props: {
      kind: 'planned',
      sport: 'cycling',
      eyebrow: 'Today · Ride',
      title: 'Sweet spot intervals before the Amstel Gold Race',
      line: '1 h 30 · 3 × 15 min',
      target: 'Z3',
      bars: [],
      next: NEXT,
      asOf: 'As of Mon',
    },
  },
  {
    name: 'No plan yet',
    props: {
      ...SIGNED_OUT,
      eyebrow: '',
      title: 'No plan yet',
      line: 'Open TrainWise to plan your season.',
    },
  },
  { name: 'Signed out', props: SIGNED_OUT },
]

/**
 * Puts one kind of Today widget on this phone until the app next comes to
 * the front and writes the real week, to see each kind on the home screen.
 */
export function WidgetSamples() {
  return (
    <View className="gap-2">
      <Text variant="caption">
        Shows on the home screen and Lock Screen until the app next comes to the
        front.
      </Text>
      {SAMPLES.map(({ name, props }) => (
        <Button
          key={name}
          testID={`widget-sample-${name}`}
          label={name}
          variant="outline"
          onPress={() =>
            TodayWidget.updateTimeline([{ date: new Date(), props }])
          }
        />
      ))}
    </View>
  )
}
