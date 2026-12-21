/**
 * Which texts the hand-lettered faces of the table objects can draw (spec 52 §4, « Noms hors latin »).
 * Playwrite FR Moderne and Shantell Sans are shipped as Latin only: a name they do not cover (Polish,
 * Turkish, Greek, Cyrillic…) is drawn whole in Source Serif 4, never half in one face and half in
 * another. Pure, so a test states the line.
 *
 * Covered: every letter in Latin-1 (French, German, Spanish, Italian, Dutch, Portuguese), plus
 * « œ Œ Ÿ ». Digits, spaces and punctuation are covered whatever they are next to.
 */

const OTHER_SCRIPT = /[^\P{L}A-Za-z\u00aa\u00b5\u00ba\u00c0-\u00ff\u0152\u0153\u0178]/u

/** The text can be drawn in a Latin-only face, letter by letter. */
export const isScriptCovered = (text: string): boolean => !OTHER_SCRIPT.test(text.normalize('NFC'))
