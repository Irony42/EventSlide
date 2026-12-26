import { describe, expect, it } from 'vitest'
import { SUPPORTED_LOCALES } from './locale'
import { TRANSLATIONS } from './testing/allTables'
import type { UiText } from './translations'

/**
 * Phrases that choose between two sentences on a value other than a plural count: a value that may be
 * absent (`null`), a zero, a "one" said as a word, a boolean. Each pair below holds the two arguments
 * that take the two roads, and the rule, stated once for every language, is that the two roads do not
 * print the same sentence: a translation that collapsed them would tell a guest "1 hours" or drop the
 * deadline from a reminder without any other test noticing. The arguments are numbers and placeholders,
 * never French wording, so the same pair serves the seven tables.
 */
type Fork = readonly [name: string, render: (t: UiText) => readonly [string, string]]

const FORKS: readonly Fork[] = [
  [
    'upload.queueDone, all already there',
    (t) => [t.upload.queueDone(3, 3), t.upload.queueDone(3, 0)],
  ],
  [
    'upload.queueDone, some already there',
    (t) => [t.upload.queueDone(3, 1), t.upload.queueDone(3, 0)],
  ],
  [
    'guestbookVoice.messageLabel',
    (t) => [t.guestbookVoice.messageLabel(null), t.guestbookVoice.messageLabel('0:12')],
  ],
  ['admin.moderationWaiting', (t) => [t.admin.moderationWaiting(1), t.admin.moderationWaiting(2)]],
  ['admin.exportBusy', (t) => [t.admin.exportBusy(null), t.admin.exportBusy(30)]],
  ['admin.exportNotReady', (t) => [t.admin.exportNotReady(null), t.admin.exportNotReady(30)]],
  [
    'admin.bookGuestbookHint',
    (t) => [t.admin.bookGuestbookHint(3, 10), t.admin.bookGuestbookHint(30, 10)],
  ],
  [
    'admin.bookWorkingDetail',
    (t) => [t.admin.bookWorkingDetail('A', null), t.admin.bookWorkingDetail('A', 40)],
  ],
  [
    'admin.bookDone, album',
    (t) => [t.admin.bookDone(40, null, 12, null), t.admin.bookDone(40, 90, 12, null)],
  ],
  [
    'admin.bookDone, until',
    (t) => [t.admin.bookDone(40, null, 12, null), t.admin.bookDone(40, null, 12, '[d]')],
  ],
  ['reveal.confirmPublished', (t) => [t.reveal.confirmPublished(0), t.reveal.confirmPublished(4)]],
  ['announcement.lead', (t) => [t.announcement.lead(120), t.announcement.lead(135)]],
  [
    'exportPurge.ready',
    (t) => [
      t.exportPurge.ready(5, '6 MB', '[d]', null),
      t.exportPurge.ready(5, '6 MB', '[d]', '[u]'),
    ],
  ],
  [
    'guestInvite.page.addressAfterReply',
    (t) => [
      t.guestInvite.page.addressAfterReply(true),
      t.guestInvite.page.addressAfterReply(false),
    ],
  ],
  [
    'guestInvite.host.printPerHouseholdHint',
    (t) => [
      t.guestInvite.host.printPerHouseholdHint(1, 1),
      t.guestInvite.host.printPerHouseholdHint(2, 1),
    ],
  ],
  [
    'guestInvite.host.repliesSummary',
    (t) => [
      t.guestInvite.host.repliesSummary(null, 3),
      t.guestInvite.host.repliesSummary('[d]', 3),
    ],
  ],
  [
    'rsvp.guest.householdPlaces',
    (t) => [t.rsvp.guest.householdPlaces(1), t.rsvp.guest.householdPlaces(2)],
  ],
  ['rsvp.host.summaryPlaces', (t) => [t.rsvp.host.summaryPlaces(1), t.rsvp.host.summaryPlaces(2)]],
  [
    'rsvp.host.momentRemoveBody, none',
    (t) => [t.rsvp.host.momentRemoveBody(0), t.rsvp.host.momentRemoveBody(2)],
  ],
  [
    'rsvp.host.momentRemoveBody, one',
    (t) => [t.rsvp.host.momentRemoveBody(1), t.rsvp.host.momentRemoveBody(2)],
  ],
  [
    'rsvp.host.momentDayAfter',
    (t) => [t.rsvp.host.momentDayAfter(1), t.rsvp.host.momentDayAfter(2)],
  ],
  [
    'rsvp.list.momentLine',
    (t) => [t.rsvp.list.momentLine('[m]', '3', null), t.rsvp.list.momentLine('[m]', '3', '1')],
  ],
  [
    'rsvp.households.summary',
    (t) => [t.rsvp.households.summary(1, 2), t.rsvp.households.summary(2, 2)],
  ],
  [
    'rsvp.households.importDone',
    (t) => [t.rsvp.households.importDone(1), t.rsvp.households.importDone(2)],
  ],
  [
    'rsvp.households.reminderMessage, deadline',
    (t) => [
      t.rsvp.households.reminderMessage('[n]', '[t]', null, null),
      t.rsvp.households.reminderMessage('[n]', '[t]', '[d]', null),
    ],
  ],
  [
    'rsvp.households.reminderMessage, link',
    (t) => [
      t.rsvp.households.reminderMessage('[n]', '[t]', null, null),
      t.rsvp.households.reminderMessage('[n]', '[t]', null, '[l]'),
    ],
  ],
  ['preparation.daysUntil, today', (t) => [t.preparation.daysUntil(0), t.preparation.daysUntil(2)]],
  [
    'preparation.daysUntil, tomorrow',
    (t) => [t.preparation.daysUntil(1), t.preparation.daysUntil(2)],
  ],
  ['preparation.remaining', (t) => [t.preparation.remaining(1), t.preparation.remaining(2)]],
  [
    'wallRemote.status.screens',
    (t) => [t.wallRemote.status.screens(0), t.wallRemote.status.screens(2)],
  ],
  ['wallRemote.left', (t) => [t.wallRemote.left(120), t.wallRemote.left(135)]],
  [
    'bookPage.groupTextsSummary, chapters and captions',
    (t) => [t.bookPage.groupTextsSummary(1, 1, false), t.bookPage.groupTextsSummary(2, 2, false)],
  ],
  [
    'bookPage.groupTextsSummary, dedication',
    (t) => [t.bookPage.groupTextsSummary(2, 2, true), t.bookPage.groupTextsSummary(2, 2, false)],
  ],
  [
    'admin.bookReadyContents, album',
    (t) => [t.admin.bookReadyContents(2, 2, 90), t.admin.bookReadyContents(2, 2, null)],
  ],
  [
    'admin.bookReadyMade, today',
    (t) => [
      t.admin.bookReadyMade(1, 'today', '[d]', '[h]'),
      t.admin.bookReadyMade(1, 'on', '[d]', '[h]'),
    ],
  ],
  [
    'admin.bookReadyMade, yesterday',
    (t) => [
      t.admin.bookReadyMade(1, 'yesterday', '[d]', '[h]'),
      t.admin.bookReadyMade(1, 'on', '[d]', '[h]'),
    ],
  ],
  [
    'bookEditor.emojiDroppedBody',
    (t) => [t.bookEditor.emojiDroppedBody(1), t.bookEditor.emojiDroppedBody(2)],
  ],
  [
    'bookEditor.lettersDroppedBody',
    (t) => [t.bookEditor.lettersDroppedBody(1), t.bookEditor.lettersDroppedBody(2)],
  ],
]

describe.each(SUPPORTED_LOCALES)('phrases that fork in %s', (locale) => {
  const table = TRANSLATIONS[locale]

  it.each(FORKS)('%s prints two different sentences', (_name, render) => {
    const [one, other] = render(table)
    expect(one.trim()).not.toBe('')
    expect(other.trim()).not.toBe('')
    expect(one.replace(/\d+/g, '#')).not.toBe(other.replace(/\d+/g, '#'))
  })
})
