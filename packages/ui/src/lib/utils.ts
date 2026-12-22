import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** Joins class names, letting a later Tailwind class win over an earlier one for the same property, as shadcn's components expect. */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))
