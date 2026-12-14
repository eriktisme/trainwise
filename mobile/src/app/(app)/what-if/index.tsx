import { router } from 'expo-router'
import { View } from 'react-native'

import { ListRow } from '@/ui/list-row'
import { Screen } from '@/ui/screen'
import { Text } from '@/ui/text'
import { WHAT_IFS } from '@/what-if/change'

/** The questions an Athlete can ask of their season, each opening a sheet to set it. */
export default function WhatIfScreen() {
  return (
    <Screen title="What if" back="Plan" backTo="/plan">
      <Text tone="muted" className="-mt-2">
        Ask a question about your season. TrainWise plans it on a copy, so your
        plan stays as it is.
      </Text>
      <View testID="what-ifs">
        {WHAT_IFS.map(({ kind, title, detail }, index) => (
          <ListRow
            key={kind}
            testID={`what-if-${kind}`}
            title={title}
            detail={detail}
            last={index === WHAT_IFS.length - 1}
            onPress={() =>
              router.push({ pathname: '/what-if/ask', params: { kind } })
            }
          />
        ))}
      </View>
    </Screen>
  )
}
