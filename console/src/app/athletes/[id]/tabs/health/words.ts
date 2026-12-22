/** One of the engine's own words as a person reads it, such as `Go easier` for `go-easier`. */
export const wordsOf = (engineWord: string): string => {
  const words = engineWord.replaceAll('-', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** Such as `14:05`. */
export const countdown = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
