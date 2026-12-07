/**
 * Whether the Thresholds on the phone were copied after the Athlete last
 * connected, so a reconnect never shows the ones from before as the ones to
 * check. With no connection time known, such as with no signal, any will do.
 */
export const copiedSince = (
  thresholds: { readonly mirroredAt: Date } | undefined,
  connectedAt: string | undefined
): boolean =>
  thresholds !== undefined &&
  (connectedAt === undefined ||
    thresholds.mirroredAt.getTime() > Date.parse(connectedAt))
