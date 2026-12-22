/**
 * A number to call: nine digits or more in a row, a single space, dot or dash allowed between them (`01 23 45 67 89`,
 * `+33.6.12.34.56.78`). A slash is not a separator and eight digits are not enough, so a date (`12/06/2026`,
 * `12.06.2026`) or a span of two years (`2025-2026`) is not one; a French number has ten digits, a Belgian one nine.
 */
const PHONEISH = /\p{Nd}(?:[ .-]?\p{Nd}){8,}/u

/**
 * Would a reader or a mail client take part of this text for a number to call? For the mails that repeat a host's words to
 * an address anybody may have typed. Judged on the compatibility form, so a no-break space or a
 * fullwidth dot separates as its ordinary twin does. It errs on the
 * side of saying yes (a run of three years), and it does not see a short number.
 */
export const looksLikePhoneNumber = (text: string): boolean => PHONEISH.test(text.normalize('NFKC'))
