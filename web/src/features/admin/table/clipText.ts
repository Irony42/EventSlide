/** A text cut to at most `max` characters (code points, never half a letter). */
export const clipText = (text: string, max: number): string => [...text].slice(0, max).join('')
