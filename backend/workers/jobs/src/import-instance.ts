/** One Workflow instance per Connection: the Athlete and when they connected, in the characters an instance ID allows. */
export const importInstanceId = (
  athleteId: string,
  connectedAt: Date
): string => `import-${athleteId}-${connectedAt.getTime()}`
