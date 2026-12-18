import { budgetDayOf } from '../../../domain/notices/mailPreferences'

/** Every album mail key starts with this: a guest who holds a row with it, sent, already has a link. */
export const ALBUM_KEY_PREFIX = 'album@'

/** The ledger key of the album mails written on this day (UTC budget day): one G7 per reply and per day. */
export const albumKey = (at: Date): string => `${ALBUM_KEY_PREFIX}${budgetDayOf(at)}`

/**
 * The marker of a mail the day's budget or a ceiling held, or that the relay refused: **G7 is never retried** (the link is
 * kept nowhere in clear), so these are the guests the host is told did not get it. Its own key, so the reply can still be
 * written to by the same day's key (a second link made the same day).
 */
export const albumUnsentKey = (at: Date): string => `album-unsent@${budgetDayOf(at)}`
