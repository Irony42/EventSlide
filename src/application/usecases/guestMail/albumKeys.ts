import type { ShareLinkId } from '../../../domain/shared/ids'

/**
 * The ledger key of the album mails of one link: one G7 per reply **and per link**. The link's **id**, never its token (the
 * token is a capability and is kept nowhere in clear). A new link, made after a revocation, an expiry or a leak, is
 * another key, so it reaches every guest again, including those who were sent the dead one.
 */
export const albumKey = (linkId: ShareLinkId): string => `album@${linkId}`

/**
 * The marker of a mail the day's budget or a ceiling held, or that the relay refused: **G7 is never retried** (the link is
 * kept nowhere in clear), so these are the guests the host is told did not get it. Its own key, so the count of what was
 * sent and the count of what was not never mix.
 */
export const albumUnsentKey = (linkId: ShareLinkId): string => `album-unsent@${linkId}`
