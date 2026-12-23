/** Guest-book messages in a book: the first 60 in chronological order (decision of 19/11/2026). */
export const BOOK_MAX_MESSAGES = 60

/** The pages of the host's own words a draft may hold: what its storage accepts (`bookEditsSchema`). */
export const BOOK_MAX_TEXT_PAGES = 200

/**
 * The most pages a draft may hold for an album of `photos` photographs. Every operation reads the whole plan, so its length
 * is bounded by the album and not by how many operations were sent. In a book `composeBook` or the editor makes, a page of
 * photographs holds at least one and none twice, a contact sheet repeats them once, and the rest (openings, missions, guest
 * book, the host's own pages, blanks) fits in the fixed part: two pages a photograph plus 400 is above them all.
 */
export const maxDraftPages = (photos: number): number => 2 * photos + 400
