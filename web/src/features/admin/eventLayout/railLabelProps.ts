/** How long a mouse rests on a glyph before its name shows. */
export const RAIL_LABEL_DELAY_MS = 250
/** After a name hides, the next glyph shows its own at once for this long: sliding down the rail. */
export const RAIL_LABEL_WARM_MS = 400

/**
 * The width below which the event menu folds to its glyphs. `EventNav.module.css` writes the same
 * `@media`, and `EventNav.railLabel.test.tsx` fails when the two part.
 */
export const RAIL_QUERY = '(max-width: 64rem)'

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
