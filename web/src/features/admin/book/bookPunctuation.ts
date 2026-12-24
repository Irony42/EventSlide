/** A no-break space. Written as a code so that it can be seen. */
const KEPT = String.fromCharCode(0xa0)

/**
 * A guest's caption breaks its lines the same way in the PDF and in the preview: a `!`, `?`, `:`, `;` or `»` typed after
 * an ordinary space stays on the line of its word, and a `«` on the line of the word it opens (spec 53, P18). The two line
 * breakers disagree on an ordinary space (a browser would put a lone `!` on a line of its own, pdfkit a lone `»`), so the
 * drawn text holds those spaces with a no-break one. The stored caption is never changed.
 *
 * The web's copy of `src/domain/book/bookPunctuation.ts`, which it may not import: the tests pin both to one table.
 */
export const keepPunctuationWithWord = (text: string): string =>
  text.replace(/[ \t]+(?=[!?:;»])/g, KEPT).replace(/«[ \t]+/g, `«${KEPT}`)
