import * as Sharing from 'expo-sharing'
import type { Ref } from 'react'
import {
  type HostInstance,
  Text as NativeText,
  PixelRatio,
  View,
} from 'react-native'
import Svg, { Circle, Rect } from 'react-native-svg'
import { captureRef } from 'react-native-view-shot'
import { useCSSVariable } from 'uniwind'

import type { ShareCardFields } from './share'

// The drawing's own units, the card's width inside its padding.
const WIDTH = 304

/*
 * The Intervals mark of packages/brand/src/logo/intervals.svg, whose two
 * colours are the accent and zone-2 tokens in each theme, so it follows the
 * phone's theme as the logo's light and dark files do.
 */
function Mark({
  strong,
  soft,
}: {
  readonly strong: string
  readonly soft: string
}) {
  return (
    <Svg width={28} height={28} viewBox="0 0 48 48">
      <Rect x={6} y={28} width={7} height={13} rx={2} fill={soft} />
      <Rect x={15.5} y={9} width={7} height={32} rx={2} fill={strong} />
      <Rect x={25} y={28} width={7} height={13} rx={2} fill={soft} />
      <Rect x={34.5} y={9} width={7} height={32} rx={2} fill={strong} />
    </Svg>
  )
}

/**
 * A race result as an image to share, story-shaped at 9:16, drawn from
 * `fields` alone, in the phone's theme. Its words never grow with the text
 * size, since it is an image of a set size.
 */
export function ShareCard({
  fields,
  ref,
}: {
  readonly fields: ShareCardFields
  readonly ref?: Ref<HostInstance>
}) {
  const [accent, soft, surface, muted, background] = useCSSVariable([
    '--color-accent',
    '--color-zone-2',
    '--color-surface',
    '--color-muted',
    '--color-background',
  ]).map(String)
  const x = (at: number) => at * WIDTH
  return (
    <View
      ref={ref}
      collapsable={false}
      className="h-160 w-90 justify-between bg-background px-7 pt-14 pb-9"
    >
      <View className="gap-1">
        <NativeText
          allowFontScaling={false}
          className="font-sans text-sm font-semibold text-muted"
        >
          {fields.date}
        </NativeText>
        <NativeText
          allowFontScaling={false}
          className="font-sans text-3xl font-bold text-foreground"
        >
          {fields.name}
        </NativeText>
        <NativeText
          allowFontScaling={false}
          className="font-sans text-base text-muted"
        >
          {fields.distance}
        </NativeText>
      </View>
      <View className="gap-5">
        <NativeText
          allowFontScaling={false}
          className="font-sans text-6xl font-bold text-foreground tabular-nums"
        >
          {fields.time}
        </NativeText>
        <Svg width="100%" height={28} viewBox={`0 0 ${WIDTH} 28`}>
          <Rect x={0} y={12} width={WIDTH} height={4} rx={2} fill={surface} />
          {fields.bar.band === undefined ? null : (
            <Rect
              x={x(fields.bar.band.from)}
              y={8}
              width={Math.max(
                x(fields.bar.band.to) - x(fields.bar.band.from),
                12
              )}
              height={12}
              rx={6}
              fill={soft}
            />
          )}
          {fields.bar.target === undefined ? null : (
            <Rect
              x={x(fields.bar.target) - 1}
              y={2}
              width={2}
              height={24}
              fill={muted}
            />
          )}
          <Circle
            cx={Math.min(Math.max(x(fields.bar.result), 12), WIDTH - 12)}
            cy={14}
            r={10.5}
            fill={accent}
            stroke={background}
            strokeWidth={3}
          />
        </Svg>
        <View className="flex-row flex-wrap justify-between gap-x-4 gap-y-1">
          {fields.forecast === undefined ? null : (
            <NativeText
              allowFontScaling={false}
              className="font-sans text-md text-muted tabular-nums"
            >
              {'Forecast '}
              <NativeText className="font-semibold text-foreground">
                {fields.forecast}
              </NativeText>
            </NativeText>
          )}
          {fields.target === undefined ? null : (
            <NativeText
              allowFontScaling={false}
              className="font-sans text-md text-muted tabular-nums"
            >
              {'Target '}
              <NativeText className="font-semibold text-foreground">
                {fields.target}
              </NativeText>
            </NativeText>
          )}
        </View>
      </View>
      <View className="flex-row items-center gap-2">
        <Mark strong={accent ?? ''} soft={soft ?? ''} />
        <NativeText
          allowFontScaling={false}
          className="font-sans text-base font-semibold text-foreground"
        >
          trainwise.dev
        </NativeText>
      </View>
    </View>
  )
}

/**
 * Makes the card an image of 1080 by 1920 pixels,
 * as a story takes it, and opens the phone's own share sheet with it.
 */
export const shareCard = async (card: HostInstance | null, name: string) => {
  if (card === null || !(await Sharing.isAvailableAsync())) return
  const uri = await captureRef(card, {
    format: 'png',
    result: 'tmpfile',
    // In points, which the phone multiplies by its pixel ratio.
    width: 1080 / PixelRatio.get(),
    height: 1920 / PixelRatio.get(),
    // A prefix to a unique name, which the share sheet and a message show.
    fileName: `${name} `,
  })
  await Sharing.shareAsync(uri, {
    mimeType: 'image/png',
    UTI: 'public.png',
    dialogTitle: `Share ${name}`,
  })
}
