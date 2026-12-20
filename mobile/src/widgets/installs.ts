/** The sizes of the Today widget, in the plain words the `widget_installed` product event carries. */
export type WidgetSize = 'small' | 'medium' | 'lock'

const SIZES: Readonly<Record<string, WidgetSize>> = {
  systemSmall: 'small',
  systemMedium: 'medium',
  accessoryRectangular: 'lock',
}

const ORDER: readonly WidgetSize[] = ['small', 'medium', 'lock']

/**
 * What `widget_installed` says today: the sizes the athlete has added, each
 * once, from WidgetKit's names. Nothing once it was told today, and nothing
 * with no widget added, so the count is of athletes keeping one.
 */
export const widgetSizesToTell = (
  families: readonly string[],
  toldOn: string | null,
  today: string
): WidgetSize[] | undefined => {
  if (toldOn === today) return undefined
  const sizes = new Set(families.map((family) => SIZES[family]))
  const words = ORDER.filter((size) => sizes.has(size))
  return words.length === 0 ? undefined : words
}
