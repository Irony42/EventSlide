/**
 * The event slug, folded from a human name.
 *
 * A transcription of `slugify` in `src/domain/shared/slug.ts`, kept character for
 * character. The host-facing create form previews the slug while they type, and the
 * server derives the same slug when the field is left empty — two implementations that
 * disagree is exactly how "the slug I saw is not the slug I got" happens. Lint forbids
 * importing the domain (the web app talks HTTP only), so
 * `src/interface/http/presenters/webMirrorsContract.test.ts` runs both on one table of cases and
 * fails when they differ.
 */

/** Published by `Slug` on the server. Here only to bound the preview, never to validate. */
export const SLUG_MAX_LENGTH = 64

/**
 * `-` plus the six random characters `EVENT_SLUG_SUFFIX=random` appends (`SUFFIX_WIDTH` in the
 * domain): the server folds the name into `SLUG_MAX_LENGTH - SLUG_SUFFIX_WIDTH` characters first,
 * so the preview does the same.
 */
export const SLUG_SUFFIX_WIDTH = 7

export const slugify = (raw: string, maxLength: number = SLUG_MAX_LENGTH): string =>
  raw
    .normalize('NFD')
    // Strip the combining marks NFD just separated: "Camille & Sacha à Lyon" keeps its
    // letters, loses its accents, so the URL survives copy-paste through any client.
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '')
