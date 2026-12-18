import type { ReactNode } from 'react'
import { ScrollView, View } from 'react-native'

import { StepProgress } from '@/ui/step-progress'
import { Text } from '@/ui/text'

/**
 * A full screen that asks for an answer: its words scroll on a small phone,
 * while the buttons stay pinned below them, above a hairline. In Setup it
 * shows the step bar; asked of an Athlete who set up before, it does not.
 * On a tab, such as the Coach's, the tab bar stays below it.
 */
export function ConsentStep({
  testID,
  step,
  title,
  lead,
  children,
  buttons,
  aboveTabs = false,
}: {
  readonly testID: string
  /** Where Setup is, or undefined outside Setup. */
  readonly step?: { readonly at: number; readonly of: number }
  readonly title: string
  /** A line above the body, for an Athlete who set up before this was asked. */
  readonly lead?: string
  readonly children: ReactNode
  readonly buttons: ReactNode
  /** Sits above the tab bar, which keeps clear of the home indicator itself. */
  readonly aboveTabs?: boolean
}) {
  return (
    <View testID={testID} className="flex-1 bg-background pt-safe">
      <ScrollView contentContainerClassName="gap-4 px-4 pt-5 pb-6">
        {step === undefined ? null : (
          <StepProgress step={step.at} of={step.of} />
        )}
        <Text variant="title" accessibilityRole="header">
          {title}
        </Text>
        {lead === undefined ? null : (
          <Text className="font-medium">{lead}</Text>
        )}
        {children}
      </ScrollView>
      <View
        className={`gap-2 border-t border-border bg-background px-4 pt-3 ${aboveTabs ? 'pb-3' : 'pb-safe-or-3'}`}
      >
        {buttons}
      </View>
    </View>
  )
}
