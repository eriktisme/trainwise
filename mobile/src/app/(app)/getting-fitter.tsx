import { View } from 'react-native'

import { SectionScreen } from '@/progress/section-screen'
import { SignSection } from '@/progress/sign-section'
import { useGettingFitter } from '@/progress/use-getting-fitter'
import { EmptyState } from '@/ui/states'

/** Progress's Getting fitter section: the Threshold, the next Goal Event's Forecast and the easy pace at one heart rate, a point a month over the season. */
export default function GettingFitterScreen() {
  const { signs, sport } = useGettingFitter()
  return (
    <SectionScreen section="getting-fitter">
      {signs.length === 0 ? (
        <EmptyState
          title="Not enough history yet"
          message="Each sign shows here once there are two months of it."
        />
      ) : (
        <View className="gap-8">
          {signs.map((sign) => (
            <SignSection key={sign.key} sign={sign} sport={sport} />
          ))}
        </View>
      )}
    </SectionScreen>
  )
}
