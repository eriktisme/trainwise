/** The line under Home's title about changes still to send, or nothing when there are none. */
export const describeWaiting = (waiting: number): string | undefined =>
  waiting === 0
    ? undefined
    : waiting === 1
      ? '1 change waiting to send'
      : `${waiting} changes waiting to send`

/** Why a stuck change matters, naming the changes held back behind it only when there are some. */
export const describeStuck = (behind: number): string => {
  const stuck = 'TrainWise has not taken this change after several tries'
  if (behind === 0) return `${stuck}.`
  return behind === 1
    ? `${stuck}, and 1 change after it is waiting too.`
    : `${stuck}, and ${behind} changes after it are waiting too.`
}
