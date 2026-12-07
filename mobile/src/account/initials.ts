/** "EV" for Erik van Dam, from the first and last names, or the email's first letter. */
export const initialsOf = (person: {
  readonly firstName?: string | null
  readonly lastName?: string | null
  readonly email?: string | null
}): string => {
  const letters = [person.firstName, person.lastName]
    .map((part) => part?.trim().charAt(0) ?? '')
    .join('')
  return (letters || person.email?.trim().charAt(0) || '?').toUpperCase()
}
