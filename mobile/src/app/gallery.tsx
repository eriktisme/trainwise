import { StatusBar } from 'expo-status-bar'
import { type ReactNode, startTransition, useActionState } from 'react'
import { useColorScheme, View } from 'react-native'
import { ScopedTheme } from 'uniwind'

import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { ListRow } from '@/ui/list-row'
import { NumberedSteps } from '@/ui/numbered-steps'
import { Screen } from '@/ui/screen'
import { SegmentedControl } from '@/ui/segmented-control'
import { sportLabel } from '@/ui/sport'
import { SportDot } from '@/ui/sport-dot'
import { Stat, StatGrid } from '@/ui/stat'
import { EmptyState, ErrorState, LoadingState } from '@/ui/states'
import { StepProgress } from '@/ui/step-progress'
import { type Tab, TabBar } from '@/ui/tab-bar'
import { Text } from '@/ui/text'
import { ZoneChip } from '@/ui/zone-chip'

const THEMES = ['Light', 'Dark'] as const
const RANGES = ['6 weeks', '3 months', '1 year'] as const

const nothing = () => undefined

// A choice the person makes replaces the last one.
const choose = <T,>(_: T, next: T): T => next

// Runs an action from a control's change handler, as React expects of actions.
const act =
  <T,>(action: (value: T) => void) =>
  (value: T) =>
    startTransition(() => action(value))

function Section({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}) {
  return (
    <View className="gap-3 pt-4">
      <Text variant="heading">{title}</Text>
      {children}
    </View>
  )
}

/*
 * Every building block in src/ui, in either theme, with sample content in
 * GLOSSARY.md's words. The largest text size comes from the phone's own
 * setting; `pnpm --filter mobile e2e:gallery` photographs both.
 *
 * Development builds only: the root layout guards this route with
 * `__DEV__`, which is false in a release build, so there a link to
 * /gallery lands on the first screen instead.
 */
export default function Gallery() {
  const system = useColorScheme()
  const [theme, chooseTheme] = useActionState(
    choose<(typeof THEMES)[number]>,
    system === 'dark' ? 'Dark' : 'Light'
  )
  const [range, chooseRange] = useActionState(
    choose<(typeof RANGES)[number]>,
    '3 months'
  )
  const [tab, chooseTab] = useActionState(choose<Tab>, 'home')
  const dark = theme === 'Dark'

  return (
    <ScopedTheme theme={dark ? 'dark' : 'light'}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View testID="gallery" className="flex-1 bg-background">
        <Screen title="Gallery" eyebrow="Development builds only">
          <SegmentedControl
            options={THEMES}
            value={theme}
            onChange={act(chooseTheme)}
          />

          <Section title="Text">
            <Text variant="title">Today</Text>
            <Text variant="heading">Fitness and fatigue</Text>
            <Text>
              Threshold work raises the pace you can hold for about an hour, and
              marathon pace sits just below it.
            </Text>
            <Text variant="caption">Tuesday · synced 6 min ago</Text>
          </Section>

          <Section title="Buttons">
            <Button label="Open guided view" onPress={nothing} />
            <Button
              label="Ask the Coach about it"
              onPress={nothing}
              variant="outline"
            />
            <Button label="Show as a table" onPress={nothing} variant="plain" />
          </Section>

          <Section title="Card">
            <Card>
              <View className="gap-1">
                <Text variant="caption">Last activity · Sunday</Text>
                <Text variant="heading">Endurance ride</Text>
              </View>
              <StatGrid columns={3}>
                <Stat label="Distance" value="64.8 km" />
                <Stat label="Time" value="2:31:40" />
                <Stat label="Climbing" value="410 m" />
              </StatGrid>
              <Button label="See the activity" onPress={nothing} />
            </Card>
          </Section>

          <Section title="Stat tiles">
            <StatGrid columns={3}>
              <Stat label="Fitness" value="48" detail="+2 in 4 weeks" />
              <Stat label="Fatigue" value="52" detail="last 7 days" />
              <Stat label="Form" value="−4" detail="slightly tired" />
            </StatGrid>
          </Section>

          <Section title="List rows">
            <View>
              <ListRow
                title="Half marathon"
                detail="Priority A"
                value="in 10 weeks"
              />
              <ListRow
                title="Autumn sportive, 160 km"
                detail="Priority B"
                value="in 20 weeks"
              />
              <ListRow
                title="Threshold intervals"
                detail={`${sportLabel.running} · 50 min · Zone 4`}
                value="Today"
              />
              <ListRow
                title="Event readiness"
                detail="Half marathon: likely 1:52, range 1:48 to 1:58"
                onPress={nothing}
              />
            </View>
          </Section>

          <Section title="Sports and zones">
            <View className="flex-row flex-wrap gap-x-4 gap-y-2">
              <SportDot sport="running" />
              <SportDot sport="cycling" />
              <SportDot sport="strength" />
              <SportDot sport="mobility" />
            </View>
            <View className="flex-row flex-wrap gap-2">
              <ZoneChip zone={1} />
              <ZoneChip zone={2} />
              <ZoneChip zone={3} />
              <ZoneChip zone={4} />
              <ZoneChip zone={5} />
            </View>
          </Section>

          <Section title="Segmented control">
            <SegmentedControl
              options={RANGES}
              value={range}
              onChange={act(chooseRange)}
            />
          </Section>

          <Section title="Setup steps">
            <StepProgress step={1} of={2} />
            <NumberedSteps
              title="Two steps, about two minutes"
              steps={[
                'Connect Intervals.icu',
                'Check your thresholds while your history comes in',
              ]}
              current={1}
            />
          </Section>

          <Section title="Empty, loading and error">
            <EmptyState
              title="No plan yet"
              message="Today's workout will appear here once your season plan is ready."
            />
            <EmptyState
              title="No goal events yet"
              message="Add the event you are training for, and the Coach builds your season plan around it."
              action={{ label: 'Add a goal event', onPress: nothing }}
            />
            <LoadingState label="Loading your week" />
            <ErrorState
              title="Intervals.icu did not answer"
              message="Your training on this phone is safe. Try again in a minute."
              onRetry={nothing}
            />
          </Section>

          <Text testID="gallery-end" variant="caption" className="pt-4">
            The tab bar sits below.
          </Text>
        </Screen>
        <TabBar current={tab} onSelect={act(chooseTab)} />
      </View>
    </ScopedTheme>
  )
}
