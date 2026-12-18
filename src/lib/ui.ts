import { twMerge } from 'tailwind-merge'

/** Joins class names and lets later utilities override earlier ones (so a component can start from a base and adjust it). */
export const cn = (...parts: (string | false | null | undefined)[]) => twMerge(parts.filter(Boolean) as string[])
