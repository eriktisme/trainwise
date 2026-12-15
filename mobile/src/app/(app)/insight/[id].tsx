import { useLocalSearchParams } from 'expo-router'

import { InsightSheet } from '@/insights/insight-sheet'

/** What TrainWise noticed, from the Coach tab, a Proposal's card or a Notification. */
export default function InsightRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <InsightSheet id={id} />
}
