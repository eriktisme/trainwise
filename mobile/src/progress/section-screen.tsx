import { useLocalSearchParams } from 'expo-router'
import type { ReactNode } from 'react'

import type { ScreenFrom } from '@/product-events/screens'
import { Screen } from '@/ui/screen'

import { SECTION_TITLES } from './progress-index'
import type { Section } from './sections'

/** A Progress section's own screen, linking back to the way the athlete came in: the index, or the bell. */
export function SectionScreen({
  section,
  children,
}: {
  readonly section: Section
  readonly children: ReactNode
}) {
  const { from } = useLocalSearchParams<{ from?: ScreenFrom }>()
  return (
    <Screen
      title={SECTION_TITLES[section]}
      back={from === 'bell' ? 'Waiting for you' : 'Progress'}
    >
      {children}
    </Screen>
  )
}
