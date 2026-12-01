import { fr } from '../lib/i18n/fr'

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)

/** The name of the "Retirer" button of a photo, whatever time it was sent at (the name ends with it). */
export const removeName = (author: string): RegExp =>
  new RegExp(`^${escapeRegExp(fr.removeFromScreen.removeAt(author, '@@').split('@@')[0] ?? '')}`)

/** The name of the "Plus d'options" button of a photo. */
export const moreName = (author: string): RegExp =>
  new RegExp(
    `^${escapeRegExp(fr.removeFromScreen.moreOptionsOf(author, '@@').split('@@')[0] ?? '')}`,
  )
