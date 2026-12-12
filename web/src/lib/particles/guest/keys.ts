/**
 * The nine « wahou » ambiances that draw their own phone decor, and nothing else: what a guest's
 * page asks before the first paint (does this event wear one?), so it carries no scene code. The
 * scenes are behind `./scene.ts` (`loadGuestDecor`), downloaded after the page has painted.
 */
export const GUEST_WAHOU_AMBIANCES = [
  'eventslide',
  'guinguette',
  'riviera',
  'champs',
  'bivouac',
  'cabaret',
  'noces',
  'billetdoux',
  'sortilege',
] as const
export type GuestWahouAmbiance = (typeof GUEST_WAHOU_AMBIANCES)[number]

export const hasGuestWahou = (value: unknown): value is GuestWahouAmbiance =>
  typeof value === 'string' && (GUEST_WAHOU_AMBIANCES as readonly string[]).includes(value)
