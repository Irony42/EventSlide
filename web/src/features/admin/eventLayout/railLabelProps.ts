/** The note under the name: the count's sentence in the warning colour, « fait » in the success one. */
export type RailLabelTone = 'warning' | 'success'

/**
 * The attributes an entry of the folded rail carries so that `RailLabel` can name it.
 *
 * `name` is the entry's own name, the one its link already gives a screen reader; `note` repeats
 * what the badge on the glyph says (« 3 photos en attente », « fait »).
 */
export const railLabelProps = (
  name: string,
  note?: string,
  tone?: RailLabelTone,
): Record<string, string> => ({
  'data-rail-label': name,
  ...(note === undefined ? {} : { 'data-rail-note': note }),
  ...(tone === undefined ? {} : { 'data-rail-tone': tone }),
})
