# Changelog

What changed in each tagged release, newest first. This file is written by hand until
releases are automated: the pull request that prepares a release writes its entry, and the
pull requests before it do not touch this file. The entries of 2.0.0 and 2.1.0 were written
after those releases were published, from their release notes, and are dated by the commit
each release was cut on.

Versions are tagged `vX.Y.Z` and mean what [docs/UPGRADING.md](docs/UPGRADING.md) says they
mean: a patch fixes, a minor adds, and only a major breaks something. The tag `gpl-final` is
not a version: it marks the last commit published under the GPL (see
[docs/LICENSING-FAQ.md](docs/LICENSING-FAQ.md)).

In an entry:

- `### BREAKING` lists what stops working and what to change. It is in a major and in no
  other release, and every major has one.
- `### Behaviour changes to check before upgrading` lists what an existing installation will
  notice without being broken by it: a migration (by number), a new limit that is off unless
  you set it, a new warning at boot, a default that is opt-in for now.
- `### Deprecated` lists what a later major will remove.

## [3.28.0] - 2026-12-28

Everything merged to `main` after the tag `v3.27.1`: pull requests #880 to #950, and #952. This is a minor release with four
themes: one date for the evening, shared by the event and its invitation; a photo book redrawn from cover to last page,
with a workshop that also works on a phone; host and guest screens that put the next action in sight; and many
corrections to printed cards, to the wall on small projectors and to uploads and downloads on a poor network. Two
migrations, 062 (`photo_auto_focal`) and 063 (`one_evening_date`), applied at start-up; no new environment variable.
A few changes to the API and new transfer limits are exceptions to what a minor release promises: they are listed under
"Behaviour changes to check before upgrading".
See [Upgrading to 3.28](docs/UPGRADING.md#upgrading-to-328) before you go.

### The room

- **The wall stays readable on small projectors** (#942, #949). On 720p, 768p, 4:3 and 5:4 screens, challenge prompts,
  long guest book messages, names, the invitation with its QR code and the reveal waiting screen stay whole. On 4:3,
  5:4 and upright screens the clothesline layout hangs three photos instead of five, so names can be read. Very long
  names can still be cut at 1080p and 720p.
- **A rehearsal wall welcomes instead of saying goodbye** (#885). An empty draft wall showed the end-of-evening thanks;
  it now shows the welcome screen with the QR code and the code, under the preparation banner. The mission card says
  where to type the code, and leaving a custom ambiance saves without an error.
- **HDR clips keep their colours in their still picture** (#933). It came out grey and flat. The clip itself is not
  converted, and clips already processed keep their picture.

### Guests

- **The next step is easier to see** (#896, #920). "Stay anonymous" is a small link under "Join", a reply for a
  household takes one line per person, and writing a guestbook message folds the photo pane away. The first privacy
  notice gives three short answers with its button above the details, and shared-album photos can be swiped.
- **Seven languages, more carefully** (#936, #946). Italian and Spanish now address the reader formally everywhere, and
  so do the Spanish, Italian and Dutch invitation pages. The first-name field says its limit, round hours keep their
  minutes and the caption question shows in full on small iPhones.
- **Join page, replies and privacy notice say what is true** (#883, #927, #929). The join page no longer says the code
  has six characters; a household with a name of 61 to 80 characters can reply without typing a first name; the notice
  under a reply states when it is erased under the new single date.
- **A transfer that fails says why** (#947, #935). "Download everything (.zip)" explains why it cannot start instead of
  saving a raw file, and a photo whose upload arrived incomplete stays on the phone with "Try again".

### Hosts and moderators

- **One date for the evening, and the hour is optional** (#903). The event and its invitation had a date each; they now
  share one, saved with its own button: "Save the date", or "Save and tell 12 guests" when that many will be e-mailed.
  No hour is shown anywhere when none was given. Where your two dates differed, the invitation's is kept.
- **The printed book is redrawn** (#897, #898, #899, #900, #904, #905, #906, #907, #913, #914, #891). Fuller covers,
  captions and names under the photos on pages with several of them ("Classic" and "Magazine"), an evening timeline on
  the contents pages from 40 photos (a large list instead in "Magazine"), large chapter openings and one double page
  ("Classic" and "Black album"), guest book words sized by their length, "The Gazette" front pages, page numbers that
  match the contents, a thank-you page without photo counts and a full-page photo to end on. A book made again will
  look different.
- **The book workshop and editor work on a phone** (#908, #909, #915, #890, #893). Settings come in five groups, in
  place of the editor's old tabs, a tap on a photo or a text opens its editor, and the button that approves the book
  now reads "Create the book". On a phone the book is read one page at a time, with the settings in tabs at the foot
  of the screen. A finished book says which PDF you hold and when it is out of date.
- **The preview shows what the PDF prints** (#888, #894, #889, #924, #928). Same crop, aimed at what matters in the
  photo; Souvenir missions no longer hidden; chapters named from the programme keep their names; an edited book shows
  today's counts; and arrow keys inside a caption move the cursor instead of turning the page.
- **The book warns about what it cannot print** (#944, #948). It cannot print emoji, nor Arabic, Hebrew or Chinese,
  for example. The check now counts the guests' names, captions and messages that will lose characters, and names each
  of your own texts that will lose letters; emoji in guests' names and in your own texts are still left out without a
  warning. Line breaks are kept in the dedication, the added text pages and the closing words. "The video has been
  started." goes away once the video is ready.
- **Printed cards come out as you see them** (#916, #917, #919, #925, #941, #945, #930). Cut or wrongly sized text from
  printing at the wrong size, before the fonts had loaded, with "reduce motion" on or on a later household sheet is
  fixed; what a design had to give up is said above "Print". Full event names on table objects, the couple's initials
  from both names, and the phone's preview button is no longer under the card.
- **Table cards, likewise** (#881, #882, #884, #892). Another print language gets its own words and sizes, landscape
  sheets no longer cut their titles, and the loyalty card stamp is no longer cut mid-word.
- **The next action is in sight, before and during the evening** (#921, #923, #901, #902). "New event" asks the
  essentials first and folds the rest; "Launch now" stays at the foot of the window; the phone screen remote shows a
  grid of 12 photos; households and invitations keep rarer actions in menus; the navigation menu of an event folds into
  "Get ready", "During the party" and "After the party".
- **After the evening, the album comes first** (#922, #895). A finished event shows one card, "The album", with
  download and share; favourites show as thumbnails. The event list, settings and guest list are quieter, with a guest
  search.
- **The console says what is really the case** (#886, #939, #943, #950). Moderation says whether photos reach the
  screen without approval; an archived or suspended event is read-only and says why; a welcome message is no longer
  lost when you leave the page; in a browser, "Sign in again" opens a new tab, so what you typed stays.
- **Sign-up asks for your name or your club's** (#887), and the date given there is filled in on your first event.
- **Changing your password ends pending reset links** (#938). Browser notifications also stop on your other
  browsers, until you open the event's replies page there.

### Operators

- **Stalled transfers give their place back** (#934). An upload or download that has stopped moving is ended. One
  gallery link can no longer hold every archive place, nor one guest every upload place of an event that has several.
- **Unreadable requests are answered as such** (#935). A compressed or multipart body that cannot be read, and a
  photo list cursor the server did not issue, were answered `500`; they are now `400`. `npm run purge` deletes an
  album's archive with the album.
- **Operator pages** (#918, #937). The Clients list sorts on every column; the signup pages no longer run into a
  request limit; every line of a client's log has its own sentence.
- **Two-step sign-in is offered to operators only** (#938), the accounts the server accepts it from, and the recovery
  codes stay on screen until you say you have noted them.

### Under the hood

- Tests, documentation and fixes to work not yet released: #880, #926, #931, #932, #940, #952.

### Dependencies and security

- fontkit 3.1.1, nodemailer 10.6.8, react-router-dom 7.18.8, vite 8.4.4 and release-please-action 5.0.4
  (#910, #911, #912).

### Behaviour changes to check before upgrading

- Two migrations, applied at start-up and forward-only: 062 (two empty columns on `photos`, filled in afterwards in the
  background) and 063 (one date per event, which removes three columns of `guest_invites`). Going back needs the backup
  taken before the upgrade. No new environment variable.
- Where an event and its invitation had different dates, **the invitation's wins**. Guest replies are erased
  30 days after the event closes, or 60 days after the party or after the last change of its date if later,
  whichever comes first. An invitation whose start was exactly the event's, with no end, now shows a day without an
  hour: if the party does start at that hour, type it again and save.
- **For API clients.** `PUT /api/events/:slug/guest-invite` no longer writes the date: a different one is answered
  `409 guestInvite.dateBelongsToEvent`. `POST /api/events` and duplication keep the hour of `startsAt` as before, or its
  day alone with the new `startTimeKnown: false`, and refuse a year outside 2000 to 2100. `pageCount` of a photo book, in the
  book and in its preview, now counts the inside pages only: two fewer than before, since the covers are not counted.
- An upload that stops arriving is answered `408 upload.timedOut` after a minute; an archive, an export or a photo
  saved from the feed whose reader takes nothing for five minutes has its connection closed. One guest holds at most 3
  upload places of one kind and, where the event has several, never all of them (2 at default settings); one gallery
  link streams at most 3 of the 4 archive places. None of this is a setting.
- A compressed or multipart body the server cannot read, or a photo list cursor it did not issue, is answered `400`
  instead of `500`, and the reaction count of a photo that is not yours and not on the wall is answered `404`.
- A photo book is written in the time zone of the event's date. An event that had a date but none on its invitation is
  read in `Europe/Paris`: if the party was elsewhere, save its date once with the right zone before making its book.
- Changing or resetting a password, or "Sign out everywhere", ends the account's browser notifications. The browser
  used to change the password gets its own back at once; any other gets them back when the event's replies page is
  opened there. Changing the password also ends pending reset links.
- A draft event's wall now receives the join code and link, for rehearsals. The code joins nothing until the event
  opens.

## [3.27.1] - 2026-12-23

Everything merged to `main` after the tag `v3.27.0`: pull requests #870, #871, #872, #873, #874, #875, #876, #877 and
#878. This is a patch release, mostly for the photo-book editor that came with 3.27.0: its drafts are kept to the size
of their album, a host working alone no longer loses the "Undo" history, and an undo no longer touches the wrong
chapter. **Upgrading is recommended for every installation on 3.27.0.** No migration, no new environment variable, no
dependency change.

### Guests

- **The mails sent to the guests of an invitation no longer repeat a phone number typed in the event's name or the
  venue** (#875). A name or a venue that reads as a number to call is replaced by the neutral wording, or left out, as
  a web address already was; the mail that invites a moderator or a co-organiser already did this. Dates and years are
  kept, but a name with nine digits in a row or more, such as "Gala 2026 12 06 18h", is taken for a number.

### Hosts and moderators

- **A book draft stays the size of its album** (#875). A draft holds at most two pages for each published photograph
  plus 400, and 200 pages of text, which is above any book the editor makes. A draft that is already larger still opens
  and can still be changed, as long as it does not grow.
- **"Undo" and "Redo" no longer lose their history** (#877). After a few undos and redos, a host working alone could be
  told that the book had changed elsewhere, and the history was gone. Undoing the removal of a chapter's last photograph
  now brings the chapter back too. Two limits remain: a guest who takes back a whole chapter can still make an older
  undo impossible, and past about 900 photographs (only where `BOOK_MAX_PHOTOS` was raised) some undos are too large to
  be sent, and are dropped with a message.
- **"Undo" changes the right chapter** (#878). When a guest had taken back every photograph of an earlier chapter,
  undoing a chapter title or a page of text could write on the next chapter.
- **The guided tour no longer covers the card it explains** (#874). On a small laptop window (1280×720 for instance),
  the bubble of "What matters now" sat on top of its card; it now narrows to stand beside it.

### Operators

- **API: undoing `restorePhoto` on a book draft works** (#876). It always answered `400 book.editInvalid`. No screen
  sends this operation today.

### Under the hood

- **The wall's frame budget knows its animated decor as soon as it is shown** (#875), so a slow machine gives the decor
  up first, as designed, and never skips that step.
- **CI** (#871, #872, #873): the unit tests run in shards, the browsers start with the run, the design-fit tests have
  their own project, and every journey runs on Firefox each night.
- **The guides for contributors and agents** are back in line with the repository (#870).

### Behaviour changes to check before upgrading

- None: no migration (the last is still 061), no new environment variable, nothing to change before upgrading.

## [3.27.0] - 2026-12-21

Everything merged to `main` after the tag `v3.26.1`: pull requests #820, #821, #822, #823, #824, #825, #826, #827, #828,
#829, #830, #831, #832, #833, #834, #835, #836, #837, #838, #839, #840, #841, #842, #843, #844, #845, #846, #847, #848,
#849, #850, #851, #852, #853, #854, #855, #856, #857, #858, #859, #860, #861, #862, #863, #864, #865, #866, #867 and
#868.
This is a minor release with four themes: a photo-book editor, so the host can read and change the book before it is
approved, with new book looks and a printer version drawn from the original photographs; a table workshop, with an
event menu, to print the evening's objects for the tables; a snippet to put the event link on a wedding website, and
mission ideas for each occasion; and, for the operator, the pages of the showcase site that signups start from. Five
migrations, 057 to 061 (`album_book_drafts`, `album_book_request_refund`, `album_book_mission_changed`, `event_menus`,
`signup_site_page`), applied at start-up; no new environment variable. See
[Upgrading to 3.27](docs/UPGRADING.md#upgrading-to-327) before you go.

### The room

- **Nothing changes on the wall itself in this release.** The photographs, the ambiances and the screen remote are as
  in 3.26.

### Hosts and moderators

- **A photo-book editor** (#820, #821, #822, #823, #824, #825, #826, #828, #829, #830, #831, #832, #833, #834, #835,
  #836, #837, #838). Until now the book was made by the box and approved as it came. The host can now open a draft of
  it, look at it page by page and change it: remove a photograph, replace it from the tray, swap two, crop it, enlarge
  it, make it the cover, choose its layout; choose for each photograph whether its caption is the guest's, none or the
  host's own; write the cover, the chapter titles, a dedication, text pages, the thanks and the closing note. Every
  text that does not fit its box is flagged, never cut, and a "Review" panel lists what to look at before the book is
  approved. Changes can be undone and redone, a second window editing the same draft is told and reloads, and "Back to
  the automatic book" drops the draft. Approving the book ("Approve the book") prints exactly what the host saw,
  including the host's own texts. The editor works on a phone: one column, the photograph's sheet rising from the
  bottom, a swipe to turn the page. It is for the owner, the co-organiser and the moderators.
- **Chapters take the names of the invitation's programme** (#827). When the invitation has a programme and a chapter
  starts within 30 minutes of one of its moments, the chapter is named after the moment, and its place goes in the
  subtitle. Books of events without a programme are unchanged.
- **A crop that shows its frame** (#841, #852). The "Crop" dialog shows the photograph with the frame of its box on
  the page, moves by dragging (mouse or one finger), zooms from 1× to 3× (slider, wheel, pinch) and answers the arrow
  keys. A crop now also applies to photographs printed whole in a mount (corners, frame, polaroid, a single or full
  Classique page), which used to print uncropped.
- **The book editor puts the book first, and can fill the screen** (#851, #853, #856). The spread is larger on a
  desktop window; the side panel only opens when a photograph is touched; the photographs left out sit in a drawer.
  "Edit full screen" (or the F key) gives the whole screen to the spread, with a floating toolbar next to the touched
  photograph.
- **More looks for the book** (#839, #843, #844, #846, #847, #848). In the book settings, a host can choose a cover
  design ("Cover design": a giant title or a notebook) and an opener for the chapters (a giant hour or a colour tab)
  on any style; the guest book words set as postcards, letter paper, columns, index cards, a pencil note or the back
  of a print; endpapers (a colour, a pattern or a mosaic of the evening's photographs); a page with the curve of the
  evening (photographs per quarter of an hour, offered from 60 photographs) and the hour in the foot of the pages; and
  "A chapter for each mission", an opener and a contact sheet for each mission answered at least three times, which
  the host can take out of the book and put back. A mission that is reworded or deleted after the book was made marks
  it as out of date, like a removed photograph does.
- **The printer version is drawn from the original photographs** (#840, #842, #845, #849). The two extra files for an
  online printer now use the originals at high quality, never enlarged past their size, and the screen copy stays
  light. Dark photographs are lightened and the printer version is lightly sharpened ("Automatic retouch", on by
  default, never on the Riso style). The files declare an sRGB colour profile. A "Printer preset" (standard, glued,
  lay-flat, no bleed) sets the bleed and, for the glued and lay-flat ones, makes the cover one sheet with the spine
  computed from the page count and the title along it.
- **Book fixes found on the way** (#835, #838, #850). A book approved from a draft now prints the host's texts
  (a first version printed none of them), a book redone after a failure or a removal no longer counts twice against
  the daily limit, a photograph with no crop gets a centred one when its layout changes instead of an error, the
  Album noir cover and back texts are readable, and the French and Italian book words use the typographic apostrophe.
- **A table workshop** (#857, #859, #861, #862, #863, #866). "Cards and poster" now has two pages, "Cards and poster"
  and "Table". On "Table" the host prints, with the evening's QR code, the photo challenges (one sheet per table), a
  card for each challenge, the menu and a folded name card per guest, with the dish chosen if the host wishes; the
  cards come from the replies or from pasted names, up to 300 a print. Six looks draw all four items: Essential,
  Bistro (a loyalty card and a book of matches), Line (a line map and direction signs), Market (a greengrocer’s slate
  and a shopping list), Hotel (a door hanger and a room-service menu) and Games (a goose board and a tarot menu). Each
  thumbnail in the list now shows its own look.
- **An event menu** (#858, #859). The host writes the menu (up to seven courses and sixteen dishes) and can show it on
  the guests' invitation under "On the menu". Duplicating an event copies it. It is the owner's and the
  co-organiser's; moderators cannot read or change it.
- **The event link for a wedding website or an online invitation** (#854, #860). A "For a website or invitation"
  button on the access card opens a dialog with the link as text and as HTML, one "Copy" each, and a QR code to
  download as a PNG. After the evening, the album card and the share-link panel offer the same for the album. Changing
  the code now warns that a link put on a website stops working too.
- **Mission ideas for each occasion** (#855, #860). A "Need ideas?" block in the missions panel offers eight ideas for
  each of seven occasions (any, wedding, birthday, family celebration, year-end festivities, friends, company), in the
  language of the event. One click adds an idea; on an empty list, "Add these 6" creates the first six. The copy was
  reviewed in the seven languages.
- **The missions list and the moderators panel are readable on a phone** (#867, #868). Each mission's text and each
  moderator's address used to be squeezed into a column of syllables beside its badge and buttons. The text now keeps
  a readable width, the badge moves under it, and the buttons wrap together under the text. The ideas block of #855
  got the same treatment.

### Operators

- **Signups are counted per page of the showcase site** (#865). The signup links of the site can carry the page they
  start from; the box keeps a daily count of requests and opened accounts for each page, and the signups page of the
  operator shows a "Site pages the requests come from" card (last 30 days and since the start, at most 20 pages,
  numbers only). A value that is not a page key is dropped, never refused. Nothing changes for a box that takes no
  signups, or while the site does not send the key.

### Under the hood

- **The wall's cadence perf test lets a slow runner stop its zoom** (#864). On the slower GitHub runners the wall may
  drop its decor and then its zoom, as designed; the test no longer reads that as a failure. Tests only.

### Behaviour changes to check before upgrading

- Five migrations, applied at start-up and forward-only: 057 (`album_book_drafts`, the host's book drafts, and four
  columns on `album_books`), 058 (`album_book_request_refund`, a `refunded` mark on the book requests, filled in for
  the existing ones), 059 (`album_book_mission_changed`, which rebuilds `album_books` so that a book can be marked out
  of date when a mission changed), 060 (`event_menus`, the event menu) and 061 (`signup_site_page`, the page of a
  signup and the daily counts per page). An older build refuses a database that has them.
- No new environment variable, nothing to set in `.env`.
- Automatic books of an event with a programme now get chapter titles from it, and a book approved from a draft prints
  the host's texts. A book nobody edits, on an event with no programme, is drawn as before.
- The printer version of a book is now drawn from the original photographs, so it takes longer to make and a book
  whose originals are gone ends as unavailable.

## [3.26.1] - 2026-12-19

Everything merged to `main` after the tag `v3.26.0`: pull request #818. This is a patch release for hosts: the
preview of a photo book in the "Riso" style no longer shows the photographs in negative. No migration, no new
environment variable, no dependency change.

### Hosts and moderators

- **The "Riso" book preview shows the photographs the right way round** (#818). Since 3.26.0, the preview tinted
  every photograph in negative: its shadows came out the colour of the paper and its highlights blue, so dark glasses
  looked white. The printed book was never affected: the PDF always printed the shadows in blue and the highlights
  close to the paper, and the preview now does the same.

### Under the hood

- **A test holds the preview's tint to the PDF's** (#818), for a black, a mid grey and a white.

### Behaviour changes to check before upgrading

- None: no migration, no new environment variable, nothing to change before upgrading.

## [3.26.0] - 2026-12-18

Everything merged to `main` after the tag `v3.25.2`: pull requests #773, #775, #777, #778, #779, #780, #781, #782,
#783, #785, #786, #787, #788, #789, #790, #791, #792, #793, #794, #795, #796, #797, #798, #799, #800, #801, #802,
#803, #804, #805, #806, #807, #808, #809, #810, #811, #812, #813, #815 and #816.
This is a minor release with four themes:
statistics and a live server monitor for the operator of a box; e-mails to the guests around the invitation, off
unless you turn them on; a co-organiser role, a way to start an event from an earlier one, a live feed for the guests
and a card to send the album; and, from the photo book to the print workshop, five new book styles and ten new card
designs. Six migrations, 051 to 056 (`site_metrics_daily`, `guest_mails`, `guest_recover_links`, `guest_mails_unsent`,
`signup_origin`, `co_host_role`), applied at start-up; two optional settings, `GUEST_MAILS` and
`GUEST_MAIL_MAX_PER_DAY`, both off unless you set them. See [Upgrading to 3.26](docs/UPGRADING.md#upgrading-to-326)
before you go.

### The room

- **Nothing changes on the wall itself in this release.** The photographs, the ambiances and the screen remote are as
  in 3.25; what is new is around them, for the guests and for the people who run the evening.

### Guests

- **The feed of the evening's photos moves by itself** (#791). The page at `/e/:slug/photos` used to be a page you
  reloaded. Approved photographs now appear, removed ones go, and captions and the "save" switch follow, over a
  channel of its own that tells the phone only "read again", never a photograph, a count or an author. At the very top
  of the page the new photographs are shown at once; scrolled down, nothing moves under the thumb (a pill counts the
  photographs held back, and a removed one leaves a placeholder of the same height). While a disposable-camera evening
  is held back, the channel tells the guests nothing. A hidden tab closes its stream after a minute, and a stream that
  stays down for 20 seconds falls back to a poll every 30 seconds.
- **A guest may leave an address with a reply, and get a receipt** (#785, #794). Only when the box turns it on (see
  "Operators"). The reply form offers an optional box, "E-mail me my link and news about the party", with an address;
  the guest gets one mail with the link to their reply, and every mail carries a "Stop receiving e-mails" link. The
  address is never shown to the host.
- **"Already replied? Get my link"** (#796). A guest who lost the link to their reply types the address they gave and
  gets one mail listing their replies; opening a link in it gives that phone a new edit token and the old one stops.
  The answer is the same whether the address is known or not, so the form cannot be used to find out who replied.
- **A guest taken off the waiting list is told** (#798). The mail says a place is free, with the link to the
  invitation; it is sent within 72 hours and never after the party has started, and only in the invitation's waking
  hours.
- **Guests are told when the invitation changes, and the day before** (#801, #803). When the host changes the hour or
  the venue, guests who said yes, maybe or waiting get one mail two hours after the last change, at most one a day and
  three per party; a guest who answered "maybe" gets one nudge. The evening before, the guests who said yes get "It's
  tomorrow", with the hour, the venue and the link, never a postal address. Neither is sent outside the invitation's
  waking hours.
- **Guests are told when the party is cancelled or back on** (#804). The public invitation of a cancelled party shows
  only its title, date and venue, takes no more replies and gives no join code. The guests who gave an address get a
  mail, and another if the host reinstates the party.
- **The album arrives by mail if the host asks** (#810). When the host makes the gallery link and ticks the option,
  the guests who gave an address and answered yes or maybe get it by e-mail, once each.
- **A discreet line inviting guests to create their own wall** (#789). At the foot of the shared album, of the
  invitation and of the feed, a short line ("A photo wall like this one for your party?" or "A party coming up? Start
  your own photo wall.") and a "Create mine" button invite a guest to open a wall of their own. It shows only on a box that takes signups, never on the wall, the upload
  page or the join screen, and a host can turn it off.

### Hosts and moderators

- **A new "Co-organiser" role** (#788). An owner can invite a co-organiser, promote a moderator to it and take it
  back. A co-organiser runs the event with the owner (settings, invitations, replies, album, moderators) but cannot
  delete the event, archive it, change its retention, rotate the join code or make and remove co-organisers. A
  co-organiser also receives the host notices and digests, can invite and remove moderators and can step down.
  Moderators keep exactly what they had. Behind it, every route of the server now asks for a capability instead of a
  rank, and a test sweeps every route against a table written by hand. Migration 056.
- **Start a new event from one of your own** (#786). The dashboard and the event home page offer "Duplicate", and the
  new event page a "Start from one of your events" choice. The copy is a draft with a new join code: it carries the
  configuration, the logo and the venue photograph, the missions, the practical information and the replies' form, and
  nothing a guest sent. Its invitation starts switched off. Only an owner can do it.
- **A card on the event page helps you send the album the day after** (#792). Once the evening is closed or archived,
  has at least one published photograph and no open gallery link, the card "Send the album to your guests" makes the
  link in one click, shows the address with an editable thank-you message in your language, and offers to copy it or
  to share it. "Later" hides it for the tab, "No thanks" for good on this device. The mail the guests get after the
  party says the album is on its way when there is no open link.
- **Mail the album link to the guests who asked for it** (#810). Making the gallery link, from the card or from the
  share panel, offers "Also send the link by e-mail to the N guests who asked for it". The panel shows the round while
  it leaves, and what could not leave stays visible after a reload. Creating a new link while the mails of the
  previous one are leaving is refused.
- **Cancel the party, and reinstate it** (#804). On the invitation, "Cancel the party" turns the public page into a
  notice and offers to mail the guests; "Reinstate" undoes it. Both are written in the audit log.
- **Two new notices to the owners** (#798). A place was freed while a waiting reply fits (at most three per event),
  and the first reply of a guest, for the owners who did not tick the daily summary. They belong to the replies'
  family under "Security and e-mails", and `HOST_MAIL_NOTICES=off` stops them.
- **A host decides whether the guests' mails are offered, and sees how many left** (#794, #810). The invitation has a
  switch, a count of the mails sent and not sent, and an envelope; never an address.
- **Turn the wall-creation line off** (#789). A new switch in the event settings, "Invite your guests to create
  their own wall", on for every event; it is hidden on a box that takes no signups.
- **The deletion notice no longer hides after "End the event"** (#812). After an evening was closed, the band that
  says when the guests' data will be erased could stay hidden for up to a minute, because the page kept a reading of
  the clock taken earlier. It now reads the clock at every render.
- **Five new photo book styles and a style selector** (#793, #797, #800, #805, #807). The book form shows its styles
  as a grid: Classic, Magazine, Souvenir and now "Black album" (black paper, photographs held by four corners,
  tracing-paper chapters), "Contact sheet" (contact sheets of 36 views with pencil circles on the most loved, and
  enlargements), "Collection" (numbered stickers to stick in, a hero sticker for a starred photograph, and "Collection
  complete n / n"), "The Gazette" (a newspaper of the evening, in columns, with a lead photograph per section) and
  "Riso" (two inks, photographs in one tint, real overprint on the screen book). The form opens on "Black album" for
  the "Midnight", "Spellbound" and "Snowflakes" ambiances and on "Riso" for "Guinguette" and "Love letter"; a book
  already made keeps its style. New design choices (cover, opener, endpapers, guestbook, timeline, hour footer, empty
  cases) go with them. Every selected photograph still appears once, in every style.
- **Ten new card designs in the print workshop** (#790, #795, #799, #806, #809, #811, #813). Print cards: "Bingo" (a
  bingo grid seeded by the join code), "Grid" (a grid of discs, filled or outlined as you choose), "Tile" (three tile
  motifs, full or thin border), "Tin" (a tin-can label with medals) and "Fanzine" (cut-out title words and a halftone
  photograph, light on ink). Invitation cards, in three compositions each (paper A6/A5, square and story): "School
  exercise book" (the circled word is yours to choose), "Mimeo" (one ink, a stamp of your choice and a duotone
  photograph), "Dance card" (the programme of the replies' moments, with a "Your dance" line), "Jar" (gingham lid,
  label and an eco mode) and "Vintage label" (a wine label with a collar as hairline or flat band). All of them use
  the event's colour in one ink, hold the household's name on a card made for a household, and keep every text at 7 pt
  or more; a card that cannot fit a text says what it dropped.

### Operators

- **A Statistics page with a live server monitor** (#781, #783). On a box with `SITE_ADMIN=on`, the operator console
  has a "Statistics" page. Its first card, "The server", gives one health word ("All is well", "Keep an eye on it",
  "Alert"), the disk with its 30-day trend and "full in about N days", the memory against its ceiling, the load, the
  event loop, the database, the 5xx and the response times, what is busy now (uploads, photo processing, clips,
  streams, mails, push, Telegram) and two 24-hour curves, refreshed every ten seconds. Only sizes and durations are
  shown, never a path or an address. The curves start again at every restart; the disk is read once a day and kept.
  The diagnostic and the activation funnel moved here from the "Clients" page. `GET /api/site/server` serves it.
  Migration 051.
- **Statistics of the instance** (#780, #787). The same page shows what was received and when (with the change against
  the previous period, a heatmap of weekday by hour, the origin and fate of the photographs, size histograms), the
  languages of hosts, invitations and guests, the events, the albums, and the clients and accounts, over 7, 30 or 90
  days or all time (`GET /api/site/stats`). Three refusals (box busy, file too large, quota full) and the language a
  new guest's phone showed are now counted per event and day: they start at zero on the day you upgrade, and go with
  the event when it is purged.
- **The figures of one client** (#779, #782). A card on each client's page shows its photographs, clips and their
  length, guests, senders, reactions and guest languages, and each of its events gets a line with its rhythm in a
  small chart.
- **Where signups come from** (#789). The "Signups" page shows how many requests and opened accounts each page brought
  (album, invitation or feed) over the last 30 days and all time. The counters hold no address and outlive the 60-day
  erasure of the requests. Migration 055.
- **E-mails to the guests, off unless you turn them on** (#785, #794, #796, #798, #801, #803, #804, #810). Two new
  settings: `GUEST_MAILS` (`off` by default, or `on`) and `GUEST_MAIL_MAX_PER_DAY` (`off` by default, or a number from
  1 to 100000 of mails to guests per UTC day). A box that sets neither sends no mail to guests. The address a guest gives is a
  new personal datum, kept in clear and erased with the reply: say so in your privacy policy before you turn it on,
  and the box needs a working relay (`SMTP_URL`, `MAIL_FROM`). A mail to a guest counts in `MAIL_FOLLOWUP_MAX_PER_DAY`
  too, so set `GUEST_MAIL_MAX_PER_DAY` lower: a boot with both set and the guests' ceiling at or above the hosts' is
  refused. The mails that wait for a better hour are replayed by the retention sweep and by `npm run purge`.
  Migrations 052 to 054.
- **`/api/about` tells whether the box writes to guests** (#785). A new `features.guestMail` is true when the box can
  deliver mail and `GUEST_MAILS` is on.

### Under the hood

- **The photo book engine is split by surface** (#793). `drawBook.ts` (960 lines) became a folder of modules (covers,
  furniture, photographs, text pages, chapters, guestbook, images, paper), with a seam the new styles stand on and a
  renderer that can report what it drew and refuse to cut a text.
- **The new fonts are shared and self-hosted** (#790). Libre Franklin, Barlow Condensed, Bricolage Grotesque, Playfair
  Display and the other faces of the new designs ship as woff2 in the web build and as TrueType in the image, with
  their SIL Open Font Licence files; nothing is fetched at run time.
- **Role checks are a table of capabilities** (#788), tagged on every route and swept by a test (ADR 0028).
- **Tests that were flaky or red are fixed** (#802, #808, #815, #816). The operator console journey no longer depends on the
  load of the CI runner: the server probe is pinned at rest when the end-to-end hooks are on (and refused in
  production) (#802, #808). The web coverage floor of 92 % is held again after the spec 46 designs, with new tests for
  the duotone, the book plates and the book settings (#815). Each invitation fit test creates its event in one request, so the
  end-to-end server no longer answers 429 to the last ones of a shard (#816).

### Dependencies and security

- **`helmet` 9.0.0** (#778). A major bump of the security headers: its Content-Security-Policy directive values must
  be a string, an array or a `Set`, and a Strict-Transport-Security `max-age` of about 100 years or more is refused.
  The server's own configuration already used arrays and the default header, and the whole suite passes with it.
- **`express-rate-limit` 8.7.6 and `nodemailer` 10.6.7** (#773), **`vite` 8.4.2** (#777), and
  **`googleapis/release-please-action` 5.0.2** (#775, a workflow that stays switched off).

### Behaviour changes to check before upgrading

- **Two new notices go to the owners by default** (#798). On a box with a mail relay, owners now get "a place was
  freed" and "the first reply of a guest" mails, with no `GUEST_MAILS` needed. `HOST_MAIL_NOTICES=off` stops them.
- **A new Co-organiser role exists** (#788). Nothing changes until an owner invites one.
- **Six migrations, 051 to 056, are applied at start-up** (#779, #781, #785, #789, #788). They only go forward: going
  back to 3.25 after a co-organiser exists, or while a photo book uses a new style, template or design choice, means
  restoring the backup taken before the upgrade. Back up first.
- **Two settings, off unless set** (#785). `GUEST_MAILS` and `GUEST_MAIL_MAX_PER_DAY` send no mail to guests on a box
  that sets neither. `.env.example` documents both; a guests' ceiling at or above `MAIL_FOLLOWUP_MAX_PER_DAY` refuses the
  boot.
- **The line inviting guests to create their own wall is on for every event on a box that takes signups** (#789). A host turns it off per
  event; with `SIGNUP=off` it never shows.
- **The photo book form opens on another style for five ambiances** (#797, #807). "Black album" for "Midnight",
  "Spellbound" and "Snowflakes", "Riso" for "Guinguette" and "Love letter". A book already made keeps its style.
- **The statistics counters start at zero on the day you upgrade** (#780). The languages of the guests read "not
  counted yet" until a new guest arrives.
- **The image is larger** (#790, #797, #800, #805, #807): the new styles embed more font files in the PDFs.
- **The guests' feed opens a stream** (#791), with its own connection limits, separate from the wall's.

## [3.25.2] - 2026-12-16

Everything merged to `main` after the tag `v3.25.1`: pull requests #770 and #771. This is a patch release for hosts:
the owner's bar on the wall is back on the bottom edge, and the language printed on cards and posters is now a visible
control at the head of the print workshop. No migration, no new environment variable, no dependency change.

### The room

- **The owner's bar on the wall sits on the bottom edge again** (#770). The bar a signed-in owner sees on the wall
  (settings, pause, full screen) had been lifted about 10rem so it would not cover a caption at 1366x768; in practice
  it floated in the middle of the photograph. It is back on the bottom edge of the wall's safe area. A long caption
  can meet it at 1280 or 1366 pixels wide, only for the few seconds the bar shows while the pointer moves.

### Hosts and moderators

- **The print language is a chip at the head of the print toolbar** (#771). Cards and posters are printed in the
  event's language, not the console's, and a host reading the console in another language did not see where to change
  it: on a laptop it was a plain list after the format, on a phone it sat in the last panel. It is now a chip tinted
  with the accent colour, first in the toolbar on both layouts, with a globe, the language named in itself (its code
  on a phone) and the platform's own list. Its tooltip, and a line in the printing panel, say "This is the language of
  the evening, not of your screen." The words "Language of the sheet" show beside it from 1600 pixels wide. On a phone
  the toolbar now has two rows (language, big view and "Print", then the view toggle), so it no longer overflows a
  375-pixel screen.

### Under the hood

- **An end-to-end test measures the owner's bar** (#770) at 1280x720, 1366x768 and 1920x1080.

### Behaviour changes to check before upgrading

- None: no migration, no new environment variable, nothing to change before upgrading.

## [3.25.1] - 2026-12-13

Everything merged to `main` after the tag `v3.25.0`: pull request #768. This is a patch release for operators of a
box with self-service signup: the accounts it opened stay listed for 30 days, and the clients list shows the occasion
each person gave. No migration, no new environment variable, no dependency change.

### Operators

- **Accounts opened by signup stay in "Accounts opened" for 30 days** (#768). The "Signups" page promised "Accounts
  opened in the last 30 days", but a request was erased by the next hourly sweep as soon as its invitation was
  accepted, which with `SIGNUP=open` happens on the confirmation page itself: an account left the list within the
  hour. A request that opened an account is now erased 30 days after it opened, accepted or not. Every request is
  still erased 60 days after it was sent at the latest, and the signup form's notice now says only that.
- **The clients list shows the occasion given at signup** (#768). A new "Occasion" column shows what the person wrote
  in the signup form's occasion field, on two lines at most, with the whole text on hover, and "—" for a client you
  created yourself. It is read from the signup request while that request is kept, so it disappears with it, 30 days
  after the account opened; it is never copied onto the client. `GET /api/site/clients` carries it as `signupNote`.

### Under the hood

- **A replies-panel test no longer depends on today's date** (#768). Its fixture closed the window on 12 December
  2026, so from the 13th the test met the "move the date" case instead of the button it checks.

### Behaviour changes to check before upgrading

- None: no migration, no new environment variable, nothing to change before upgrading. Requests whose account opened
  before the upgrade were already erased and do not come back.

## [3.25.0] - 2026-12-12

Everything merged to `main` after the tag `v3.24.0`: pull requests #748, #752, #754, #755, #756, #757, #758, #759, #760,
#761, #762, #763, #764 and #765. This is a minor release about ambiances: two new ones for Valentine's Day and
Halloween, a moving decor for all thirteen drawn looks on the wall and on the guests' phones, special moments on the
wall (a countdown at New Year, a host's button for a toast), seasonal ambiances offered first, and the QR alone in the
corner of the full-screen layout. One migration, 050 (`wall_moment`, where the host's moment is kept), applied at
start-up; nothing to set.

### Hosts and moderators

- **Two new ambiances, "Love letter" and "Spellbound"** (#752). "Love letter" is for Valentine's Day: a burgundy night,
  warm lights, a sealed envelope and rose petals. "Spellbound" is for Halloween: an indigo night, a pale moon, bats and
  lit jack-o'-lanterns in the mist, nothing gory, fine for a children's party. Both are dark, with original painted
  grounds, faces the image already ships, and their names and sentences in all seven languages. "Appearance" now offers
  fourteen choices: the EventSlide look, twelve ambiances and "Custom".
- **The ambiances of the season come first** (#754, #755). "Appearance" and the wall's panel group the ambiances: "In
  season" first, then "All year round", "Custom", and a folded "Out of season (n)" group with the ambiances that belong
  to another time of year ("For a party at another time of year."). The season is read on the event's date, or today
  when it has none, so a Halloween party prepared in August sees "Spellbound" in season. The ambiance an event wears is
  never folded away. "Champagne" is put first around New Year and stays among the year-round ones the rest of the year.
- **An ambiance for the season at creation** (#755). The new event form offers, under the templates, an optional row
  "An ambiance for the season?" with the ambiances in season on the typed date, and "Keep the usual ambiance" first. It
  replaces the template's ambiance and nothing else. The row is not shown when no ambiance is in season.
- **"Special moment"** (#756, #757). For an ambiance that has one, "Appearance" and the wall's panel show a "Special
  moment" switch under the ambiances, on by default, with a sentence that says what happens and when, and a "See a
  trial" link that opens the wall in a new tab and plays it once. Six ambiances have a moment on a date, at midnight by
  the clock of the machine that shows the wall: on 31 December "Midnight" and "Champagne" count down to "Happy New Year"
  and the year; on 24 December "Christmas Eve" and "Snowflakes" show the clock, then "Merry Christmas"; "Spellbound"
  strikes midnight on 31 October and "Love letter" opens an envelope on 14 February. Five have a moment the host starts
  from the screen remote, which shows a "Start “…”" button while the switch is on: "Round on the house" (Guinguette),
  "Cheers!" (Riviera), "To the happy couple" (Wedding), "Curtain up" (Cabaret) and "Stoke the fire" (Bivouac). A
  moment fills the whole screen for 11 to 30 seconds (30 for New Year). The host's moments play on every screen of the
  event together, even on a paused wall; the date ones play only while the slideshow runs.
- **The QR alone in full screen** (#763). A new wall setting, "In full screen, the QR alone without the text", on by
  default: in the "Full screen" layout, the one an event uses until it picks another, the corner card shows its QR and
  nothing beside it. The other layouts and the empty wall keep the code and the address beside the QR, which is the way
  in for a phone that cannot read one. The box is in the wall settings and in the QR part of the wall's panel.
- **The photo book's style cards keep long words inside** (#765). In German and Dutch a style's hint ran past its card
  on the book page; the words now break with a hyphen.

### The room

- **Every drawn look has a decor that moves** (#756, #757). Behind the photographs, a scene per ambiance: stars and
  distant fireworks for "Midnight", bubbles and glints for "Champagne", string lights for "Christmas Eve", snow in three
  depths for "Snowflakes", and a scene of its own for each of the others, the EventSlide look included. When a
  photograph arrives, a short flourish plays on it, at most one every four seconds, and never on a caption, the join
  card, the QR or a mission. In "Midnight", "Champagne" and "Christmas Eve" a gold shine crosses the event's name on the
  welcome and end screens. "Christmas Eve" keeps only its lit garland (the second one is gone), and "Wedding" trades
  its corner ornaments for a fine double frame.
- **The decor gives way first** (#756, #757, #760). When the projecting machine cannot keep up, the moving decor is the
  first thing the wall gives up, and the ambiance's still ornaments stay. A machine set to reduce motion keeps a still
  decor and no flourish. A wall whose slides do not advance on their own (interval 0) draws none; a pause from the remote
  does not stop it. A tab in the background pauses it. The festive ambiances' join card is now solid, and the arriving
  slide covers the leaving one while they cross, so the ground no longer shows through.

### Guests

- **The phone pages wear their ambiance's decor** (#756, #757). The join and upload pages draw a lighter version of the
  wall's decor, only in the margins and never on text, fields or buttons, and a small flourish when a photograph is
  sent. The decor is downloaded on demand, one piece per ambiance, so a guest downloads no more than before overall.
- **The queued photograph's status fits its pill** (#762). Sent with the network cut, a photograph showed "Will go as
  soon as the network is back", and on a narrow phone the words ran past the pill and under the remove cross, in all
  seven languages. The status now wraps inside it.

### Under the hood

- The unused half level of the decor is removed, and a moment that is already playing restarts only when its tab comes
  back, not when the machine's load changes (#760).
- The README's nine screenshots are retaken with the current design, its text counts the new ambiances and the two new
  languages, and `scripts/showcase.mts --readme` reproduces how they were taken (#761, #764).
- New end-to-end specs hold the queued status and the book's style cards inside their boxes in every language (#762,
  #765).

### Dependencies and security

- Playwright 1.65.2 (and its CI image), Prettier 3.10.2 and other development tools (#758); nodemailer 10.6.4 and vite
  8.4.1 (#759); actions/setup-node 7.2.0 (#748).

### Behaviour changes to check before upgrading

- One migration, 050 (`wall_moment`), applied at start-up: three empty columns that keep the host's moment. Nothing has
  to be set in `.env`.
- Events shown in the "Full screen" layout, which includes every event that never chose a layout, lose the text beside
  the corner QR at the upgrade: "In full screen, the QR alone without the text" is on unless the host unticks it.
- "Special moment" is on for every event, existing ones included. A wall in "Midnight" or "Champagne" whose slideshow
  is running at midnight on 31 December shows the countdown on its own; untick "Special moment" to keep it off.
- Walls and guest phones draw a moving decor in every ambiance but "Custom", the default EventSlide look included.
  "Christmas Eve" loses its second garland and "Wedding" its corner ornaments (a double frame instead).
- `POST /api/events` takes an optional `ambiance`; `PUT` and `DELETE` `…/wall-remote/moment` start and end the host's
  moment; the wall response carries the moment and `joinCard.qrOnly` (see `docs/API.md`).

## [3.24.0] - 2026-12-11

Everything merged to `main` after the tag `v3.23.0`: pull requests #743, #744, #745 and #746. This is a minor release
about uploads under load: a photograph is staged on disk while it arrives, clips get upload slots of their own,
photographs are processed two at a time whatever the number of uploads, and the queue behind them is bounded. No
migration; three optional settings, each with a default that needs no change.

### Guests

- **A clip being sent no longer blocks the photographs of the event** (#744). A phone clip takes two to five minutes to
  arrive on venue Wi-Fi and held an upload slot for all of it, so the other guests' photographs were answered "A lot of
  uploads are in progress. Try again in a moment." for as long. Clips now have slots of their own: a clip in flight
  never takes a photograph's slot and a photograph never takes a clip's. Voice messages stay with the photographs.

### The room

- **The wall keeps reading its pictures while photographs pour in** (#745). Processing a photograph used the same four
  threads the server reads files with, so from four photographs processed at once a stored picture waited. Measured on
  the hosted box (2 vCPU), 95th percentile: 1.7 s with four uploads at once and up to 10.9 s beyond, on 09/12/2026;
  100 ms at most with four to twenty-four at once, on 11/12/2026, now that two are processed at a time.

### Operators

- **Photograph uploads are staged on disk, not held in memory** (#743). A photograph streams to a file under
  `MEDIA_ROOT/.uploads` while its request arrives and is read back one file at a time when its turn comes, so a slow
  body on venue Wi-Fi holds disk for the minutes it takes, not RAM. A request removes what it staged on every way it can
  end while the process lives (answer, refusal, error, hang-up, body deadline), and the directory is emptied at boot.
  The limits and the answers are unchanged (`413 upload.tooLarge` past 150 MB per request).
- **Clips have upload slots of their own** (#744). `MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS` and
  `MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS_PER_EVENT` are optional; left blank, the clip pair is the photo pair as it
  resolves (4 and 3 by default). A per-event figure above the clip total refuses the boot.
- **Photographs are read and rendered two at a time, process-wide** (#745). `MAX_CONCURRENT_PHOTO_PROCESSING` (1 to 16,
  2 by default) is a first-come-first-served gate, per file, shared by the web route and the Telegram worker. A
  photograph that waits holds its file on disk and nothing in memory, and its request keeps its upload slot, so a guest
  sees a slower answer, not a refusal. Memory for photographs is now the gate times one decode, no longer the upload
  slots times one decode: with eight unshrunk 48-megapixel uploads at once the hosted box peaked at 1 324 MB, against
  1 879 MB before. The cost is throughput: 60 to 61 photographs a minute instead of 64 on that box.
- **The upload slots can be raised without freezing the wall** (#745). `MAX_CONCURRENT_UPLOAD_REQUESTS` now bounds what
  arrives, not what is decoded. Measured on the hosted box with 12 slots and 10 per event: ten uploads at once on one
  event, no refusal, a stored picture read in 100 ms. More slots turn refusals into waiting; they do not process more
  photographs a minute.
- **The queue at the gate is bounded** (#746). A request whose client hangs up after sending its body frees its slot
  while its work goes on, so the slots did not bound those. A photograph upload is now refused at admission, before its
  body is read, with `429 upload.busy` and `Retry-After: 20`, while twice `MAX_CONCURRENT_UPLOAD_REQUESTS` requests are
  waiting at the gate (8 by default; derived, nothing to set). The unit is a request, whatever its number of files.
  Clips, voice messages and the Telegram worker are never refused by it. The web app waits and sends again by itself
  for about two minutes, then shows the refusal with a retry button.
- **A forced shutdown says what it cut** (#746). When the grace period ends with photograph requests still waiting at
  the gate, the server logs a `warn`, `photo requests were still waiting at the gate, cut by the forced exit`, with
  their number.

### Under the hood

- A contract suite holds the gate and its test double to the same promises, and guards keep the documents of the new
  settings agreeing with the code (#745, #746). `docs/SECURITY.md`, `docs/API.md` and `compose.yaml` carry the memory
  arithmetic and the measurements of 09/12 and 11/12/2026 (#743 to #746).

### Behaviour changes to check before upgrading

- No migration (the last is still 049). Nothing has to be set in `.env`: the three new settings are optional.
- Photographs in flight now take disk under `MEDIA_ROOT/.uploads` (up to 150 MB per request) instead of memory.
- Clips no longer share the photographs' upload slots, so photographs and clips can now fill their slots at the same
  time. At the defaults the arithmetic of `compose.yaml` gives about 970 MB: 2 x 200 MB of photographs being decoded,
  4 x 80 MB of clips, the process and one clip transcode. That is an estimate for ordinary photographs: unshrunk
  48-megapixel photographs measured 1 324 MB on their own. On a container with less memory than the 2 GB of
  `compose.yaml`, lower `MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS`, and `MAX_CONCURRENT_PHOTO_PROCESSING` to 1.
- Photographs are processed two at a time. On a box with more than two cores that lowers the throughput under load
  (file reads stay fast): raise `MAX_CONCURRENT_PHOTO_PROCESSING`, and `UV_THREADPOOL_SIZE` with it, if you have the
  cores and the memory.
- A photograph upload can now be answered `429 upload.busy` with `Retry-After: 20` (the queue at the gate is full), as
  well as with `Retry-After: 2` (no upload slot free), as before.

## [3.23.0] - 2026-12-09

Everything merged to `main` after the tag `v3.22.1`: pull requests #739 and #740. This is a minor release: four festive
ambiances for Christmas and New Year's Eve, and a server that keeps a core for the walls while it encodes a clip, keeps
running when a stray promise fails and refreshes SQLite's planner statistics. No migration, nothing to set.

### Hosts and moderators

- **Four festive ambiances** (#739). "Appearance" now offers twelve ambiances. Two are for Christmas: "Christmas Eve"
  (dark, a lit fir and bokeh, a fir garland with bulbs) and "Snowflakes" (light, snowy firs in mist, snowflakes and a
  knitted jacquard). Two are for New Year's Eve: "Midnight" (dark, fireworks over the rooftops, streamers and confetti)
  and "Champagne" (light, a gold bubble blur, a gold fringe and bubbles). Each comes with its own faces, from fonts the
  image already ships, and its names, sentences and audiences in all seven languages. "Snowflakes" and "Champagne"
  follow the light rules of "Wedding".

### The room

- **The festive ambiances on the wall** (#739). The wall takes the ground, the join card and the scrim of the four new
  ambiances, with no ornament, as for the others. The poster, the A5 sheet and the A6 cards print under them too.

### Guests

- **The guest pages in the festive ambiances** (#739). A guest's phone pages wear the event's
  festive ambiance, with its ornaments.

### Operators

- **A clip no longer takes every core while it encodes** (#740). The video encoder now uses all cores but one (one on a
  two-core box), so a guest's clip cannot starve the live wall. The decoder is left as it was.
- **An unhandled promise rejection no longer restarts a running server** (#740). Once the server listens, one is
  logged at `error` as `unhandled rejection`, with its stack and a running `count`, and the process keeps serving. An
  uncaught exception still logs and exits, as before. An alert that counts `error` lines still catches one that repeats.
- **SQLite's planner statistics are kept fresh** (#740). `PRAGMA optimize` runs once a day while the server is up and
  once at shutdown, before the last WAL checkpoint; it does nothing unless the data changed. A failure is logged at
  `warn` (`sqlite optimize failed`) and never stops a shutdown.

### Under the hood

- The Telegram bring-up ends in a defined state when it throws, a guard lists the background jobs started at boot, and
  the comments and `docs/ARCHITECTURE.md` say what an escaped rejection now does (#740).

### Behaviour changes to check before upgrading

- No migration (the last is still 049), nothing to set in `.env`.
- A rejected promise nobody awaited used to exit the process (and restart the container); it is now an `error` line,
  `unhandled rejection`, and the server keeps running. If you relied on the restart, alert on that line instead.

## [3.22.1] - 2026-12-09

Everything merged to `main` after the tag `v3.22.0`: pull requests #732 to #737. This is a patch release: a guest's
photo waits for a free upload slot instead of failing, the filmstrip wall no longer freezes, the full-screen photo stays
centred beside the missions, the poster prints on one page under an ambiance, the join card's print leads to the cards
workshop, and a client hanging up is no longer logged as an error. No migration, nothing to set.

### The room

- **The filmstrip keeps drifting for the whole evening** (#732). On a projector that had two slow seconds (a burst of
  decodes, a busy machine), the "Filmstrip" layout stopped its drift for the rest of the night: the strip stood still
  for a whole slide and jumped one frame. The drift now stops only on a machine that cannot keep up at all, with the
  crossfade. It also restarts when the photo on screen changes mid-slide (the photo was taken down) or the interval
  changes, instead of reaching its end early and holding still until the next slide.
- **The "Full screen" photo stays centred when the event has missions** (#737). The mission column used to push the
  photograph aside (263 px off-centre on a 1920×1080 screen). The photograph now stays centred and at full size: a
  portrait photo leaves room on its sides for the whole list, and beside a landscape photo the list folds into a
  one-mission card in the top corner, with a short animation (a plain cut under reduced motion).

### Guests

- **A photo waits for a free upload slot instead of failing** (#736). When every upload slot of an event was taken (a
  phone sending a clip holds one for minutes), each photo sent meanwhile failed at once with "A lot of uploads are in
  progress. Try again in a moment." and the guest had to press "Try again". The photo now waits and goes again by
  itself, longer each time (up to 30 s between tries, never sooner than the server asks), for up to two minutes; only
  then does it fail as before, with its retry button.

### Hosts and moderators

- **The join card's print button opens the cards workshop** (#734). On the event page, the "To join the evening" card
  printed itself (a bare QR code, the code and one sentence). Its button, now "Print cards or a poster", opens "Cards
  and poster" with its designed cards and the poster, and the toast after a code change offers "Print new cards" there.
  An archived event gets no button. Ctrl+P on the event page still prints the plain card.
- **The poster prints on one page under an ambiance** (#735). With an ambiance that draws ornaments (Guinguette,
  Riviera, Champs, Bivouac, Cabaret, Noces), the A4 poster, the A5 sheet and the A6 cards printed a blank page after
  them. The ornaments stay on screen and no longer reach the paper.

### Operators

- **A visitor leaving is no longer logged as an error** (#733). A browser cancels the thumbnails still loading when its
  reader leaves a shared album, and a phone that drops an upload closes its request; both were logged at `error`
  (`gallery media failed mid-stream`, `unhandled error` / `Request aborted`), which set off alerts that count error
  lines. They are now logged at `info` (`connection closed before the end`, `request abandoned by client`). A source
  that really fails, and a complete request that fails, are still errors.

### Behaviour changes to check before upgrading

- None: no migration (the last is still 049), no new environment variable, nothing to change before upgrading. If your
  alerting counts `info` lines, the two client hang-ups above now appear there instead of under `error`.

## [3.22.0] - 2026-12-07

Everything merged to `main` after the tag `v3.21.2`: 112 pull requests, #615 to #730 (the wall remote as #615 to #619,
the "Prepare the evening" list as #622 to #627, the carton design as #624 to #654, the wall missions as #656 to #660,
the seal button as #661, #669 and #670, moderator and operator deletion as #665 to #667, Dutch and Portuguese as #650,
the hosts' feedback as #671, the guest bundle as #674, #686 and #688, the operator's two cards as #684 and #687, and the
fixes of a UX pass made on 07/12 as #694 to #728, with #730 proofreading their translations). This is a minor release: a
host can steer the wall from a phone, the evening's preparation is one list, every guest, wall and console screen wears
the same invitation-card look, EventSlide speaks seven languages, the operator gets an Activation card and a Diagnostic
card, and a pass over the guest, host and wall screens fixed what a first-time user trips on (a send button buried
under the privacy notice, an evening ended in one press, a draft's code answered as a wrong code). Four migrations,
046 to 049, applied at start-up. Five new settings, all optional and all inert unless you set them
(`SIGNUP_DISK_HEADROOM_CLIENTS` and `MAX_GUESTS_PER_EVENT` have defaults that change nothing for a normal box).

### The room

- **A remote for the wall** (#615, #616, #617, #619). On the event page, in the menu and on the phone console, "Screen
  remote" drives every wall of a live event from one hand: "Pause all screens" holds the slide (it lasts until "Resume
  all screens"; announcements still show), "Put a photo up front" shows one of the latest photos for 15 s, 30 s, 1 min or
  until it is taken off, "Hide the QR card" hides the join card for 10 minutes, and "Cut the announcement" ends an
  announcement that is on screen. The server holds the state, so a screen that connects late obeys the same order; the
  page says how many screens are open. The state is erased when the event stops being live.
- **Missions on the wall** (#656, #657, #658, #659, #660, #685). The invitation card on the wall carries the list of
  missions (6 per page); the spotlight layout gives them a column; every sixth photograph a full-frame mission card
  appears. The cards keep clear of the corner card and of a guestbook message, and with the QR card put away the missions
  stay in their slot instead of floating over the photographs.
- **A wall that follows the new look** (#629, #651, #652). The wall's welcome card is the hero, the QR side is quiet,
  cartons sit on a raised dark card with the accent on details only, and the end screen gets a heart (#654).
- **Wall keys act on what is on screen** (#688). A key pressed in the instant a card appeared (for example "Q" right after
  the invitation card is drawn) could be ignored; it now acts on the card in view.
- **The wall reads once more when its stream first opens** (#676). A change published between the wall's first read and
  its live connection (an announcement, a removed photo) is no longer missed until the next read.
- **The mixed wall gives its first spotlight photo a whole slide** (#693). When the overview handed over to the
  spotlight, the photo on screen was already mid-slide and could stay for a second or less, twice per cycle. The slide
  clock now restarts with the layout, so the photo gets the full interval; a change of layout with the key or from the
  settings does the same.
- **The collage is full from its first frame** (#720). It used to start on one photo and gain a cell per slide, so the
  screen was mostly empty for the first minute or so. It now shows every photo the wall holds, up to twelve cells (nine
  beside the invitation column), and the cells then turn in turn as before.
- **The QR card prints the join code once** (#703). The big code was repeated in the line under it; that line now gives
  only the address, so the code in view is the only one.
- **The missions panel can be read from the back of the room** (#717). Title and prompts are in the main ink at the
  caption size instead of grey on dark, and a line under the title says "Send the photo from your phone".
- **A portrait screen uses its height** (#715). On an empty wall the welcome card is on top and the QR code under it, a
  size larger; in the spotlight, the bars above and below the photograph are lit with the photograph's own blur on a
  plain dark ground. The photograph itself is still shown whole, never cropped.
- **A wall that cannot be served says so** (#701). For a mistyped address or an archived event the screen reads "This
  screen is not available" and gives the two likely causes, and it stops knocking on its live stream; it looks again
  every 30 seconds, so a draft that opens still wakes it. It used to promise it would switch on by itself and send a 404
  every few seconds for ever.
- **The pause pill reads "Wall paused"** (#723).

### Guests

- **Every screen in the invitation-card look** (#625, #628 to #632, #638, #640 to #644, #646 to #649, #653). The vocabulary
  of the guest invitation (eyebrow, ornament, medallion, ring tiles, seal, stub, hand note) is shared by the guest
  pages, the shared album, the host's event list and header, the wall and the consoles, each in the event's ambiance.
  The invitation page follows the reader's language and says what each reply state means (#639, #640). Many small fixes of
  the audit that followed: a closed evening keeps its feed link and says nothing about future photos (#645, #672, #685),
  320 px phones, a long German word no longer widens the page, keyboard focus rings, and the first of the month is "1er"
  in every French date and mail (#654).
- **Caption beside the send button** (#670). In "Upload", the caption field is always open next to a round send seal,
  and its placeholder asks the question; videos go through the same photo pickers as photos. There is no "Caption" button
  to press first.
- **A seal on the way in** (#661, #669). The "seal" button (a gradient edge around a glyph) is the guest's send button
  and marks the way in: "Join", the album unlock, the rehearsal page, "Sign in", "Confirm and open my account" and the
  invitation's link to the wall. Other buttons are unchanged.
- **Previous and next in the album viewer** (#644 to #649). The viewer of a shared album moves between photographs
  without closing.
- **Dutch and Brazilian Portuguese** (#650). The app, the mails, the CSV labels and the Telegram bot's replies exist in
  `nl` and `pt` as well as `fr`, `en`, `de`, `es` and `it`. The language picker offers them and a browser asking for
  `pt-PT` or `nl-BE` gets the nearest. German addresses the reader as "Sie" everywhere (#654).
- **A smaller first load on a phone** (#674, #686, #688). Each UI language except French is its
  own chunk: the guest's eager JavaScript goes from 581 kB to 234 kB gzipped, and a guest in another language fetches one
  table of about 60 kB. The service worker no longer precaches the six other tables: it keeps only the language the
  guest uses, including a table the page loaded before the worker took control, so a reload while offline stays in that
  language instead of falling back to French (#686, #688). A table that has not arrived after 4 seconds leaves the page in French rather than waiting.
- **A guest ceiling** (#683). A new device is refused with `409 event.guestsFull` once an event holds
  `MAX_GUESTS_PER_EVENT` guests (default 10000); see the behaviour changes below.
- **The privacy notice no longer hides the send button** (#694). "Before your first photo" opens with one line saying
  what the details cover, the four answers folded under "Read the details", and "I understand" on the first screen of a
  phone. When the host has changed a setting since the guest last agreed, the answers start open. The acknowledgement is
  still required before the first photo.
- **Picking and sending photos** (#702, #709, #711, #713). A file that is not a photo (a text file, a PDF, an empty
  file) is refused when it is picked, with a line naming it, instead of failing after "Send"; a very large photograph
  is kept with a note that preparing it may take a moment. Missions fold away and a chosen one shows "Chosen", so the
  send pane takes 44 % of a 390 px phone screen instead of about half; the pickers read "Choose from your photos" and
  "Take a photo or video". A photograph waiting for the host says "Waiting for approval" in words beside its clock, a
  sent video offers "Close" instead of "Remove", and the chosen mission is cleared once a whole batch has left the
  phone. When the host ends the evening while photos are ready, the page says they were not sent, offers no retry, and
  the thank-you counts only published photographs, with a line for those still waiting.
- **The guestbook form is not hidden by the send pane** (#698). "Leave a note" scrolls the form clear of the pinned
  upload pane, so the text box and its send button can be reached.
- **A draft's code says the event is not open yet** (#722). A guest who types or scans the code of a draft used to see
  their correct code in red, "no open event matches". The page now reads "This event is not open yet", gives the
  opening date and time when the host scheduled one, and offers to try again or "Enter another code", with no join
  buttons. The server answers `404 event.notOpenYet` for that case only; see the behaviour changes below.
- **"Not your event?" asks first** (#724). It cleared the phone's session on one tap, next to the send actions. It now
  opens "Leave this event on this phone?", says what is lost (the photos and voice messages waiting to be sent), and
  offers "Stay" (focused) or "Leave the event". On the feed, the upload screen and the join page.
- **The invitation page leads with the reply** (#725, #727). Before the evening, while replies are open, the top button
  reads "Answer the invitation" and goes to the "Will you be there?" block; the wall button follows it. Saying yes or
  maybe with moments on offer and none ticked is refused in the form ("Pick at least one moment.") without a round
  trip, and on a household link the people counter starts at the household's places instead of 1.
- **The photos of the evening show captions and reactions** (#726). Each photo shows its caption, and the number of
  reactions beside each face when it is above zero, with this phone's own taps counted at once. The save button reads
  "Download" (it downloads), and "Send your photos" is hidden once the evening no longer accepts any. The feed is still
  refreshed by hand with "Refresh".
- **The shared album fills a laptop** (#728). From 48rem the grid uses the width up to 78rem while the head and the
  download bar stay narrow; on a portrait phone the photograph in the viewer bleeds to the edges and may use 70 % of the
  height. On a film evening one sentence says that photos download at full resolution, without the film look or
  location data, instead of two near-copies.
- **The six translated languages were proofread** (#730). The lines the fixes above added or changed in German, Spanish,
  Italian, Dutch, Portuguese and English were read against the French source: 33 corrections of register and calques
  ("Event link" for "Link of the event", the formal "usted" for the host in Spanish, and so on). No key or placeholder
  changed.

### Hosts and moderators

- **"Prepare the evening" is the whole list** (#622, #623, #626, #627, #639). The preparation card on the home page is
  short; "Prepare the evening" in the menu shows every line as a sentence about what was chosen or why it matters, with
  the date, the invitation and its replies read from what the event already holds. "Keep this setting" and "No
  invitation" are the host's own words, and "No invitation" can be taken back. The menu shows how many lines are left,
  a tick on the done ones, and an entry to "Test my event". Each line's page has a bar to go back and on to the next
  line. "Choose a date" lands on the date section (#668), and switching an invitation on uses the date already typed
  (#639). The guided tour of the event page reads well on a phone.
- **Delete a photo for good from the console** (#665, #666). A moderator can delete a photo, whatever its status, from
  the viewer of the desktop console, from the bin of the phone console, and from "More options" of a photo on the wall,
  after a confirmation, so that test shots free their disk space. A refusal is still one tap.
- **Your feedback** (#671, #678). With `HOST_FEEDBACK=on`, the owner of a client is asked once, after an evening is
  finished, how it went: one to five hearts, a few words, and a choice to let them be published on the website, possibly
  translated, with a first name. An evening is finished when it received at least 10 guest photographs (rehearsal
  excluded) and is closed or archived, or has had no photograph for 4 hours. One mail per account, ever; "Later" brings
  the card back for another evening only. The card also shows in "Your feedback" in the account's page, where the host
  can delete it.
- **Logo from a phone** (#620). The logo upload accepts a photograph taken with a phone: the limit is `MAX_UPLOAD_BYTES`,
  not 2 MiB.
- **The address field only where it applies** (#621). "Address" is no longer offered on the creation form when the box
  has `ALLOW_CUSTOM_SLUGS=false`; `GET /api/about` publishes it as `features.customSlugs`, and `features.slugSuffix`
  previews the random ending.
- **Consoles read once when their live stream first opens** (#682). The moderation queue (desktop and phone), the
  guestbook queue and "Remove from screen" no longer miss a photograph that arrived between their first read and the
  opening of their live connection. The countdown of a running challenge no longer flashes (#676, #682).
- **Language and wording** (#654, #645). French dates read "1er" and a day or a plural of zero is written in the singular
  in the French console; the hosts' mails follow the same rule.
- **Ending the evening asks first** (#695). "End the event" ended it on one press, in the events list next to
  "Moderate" and on the event page. It now opens a dialog saying guests stop sending, that you can reopen the event, and
  how many photos are still waiting. Reopening is still one press.
- **The moderation console is honest about a refusal** (#696). "Z" is described as undoing the last decision "except a
  refusal", and pressing it right after a refusal says it cannot be undone and offers "See Rejected", instead of
  flashing "Nothing to undo."
- **Pending moderator invitations are listed** (#699). After "Invite" without a mail, the link was shown once and then
  gone. The Moderators page now lists "Pending invitations" with "New link" (or "Resend" when it was mailed), which
  replaces the old link, and "Cancel invitation". The box keeps only a digest, so a link itself is never shown again.
  `GET /api/events/:slug/moderators/invitations` and `DELETE /api/events/:slug/moderators/invitations/:id`, owner only
  (see [docs/API.md](docs/API.md)).
- **"Date and time" ticks when a date is given** (#700). The line of "Prepare the evening" never ticked, because it
  read a field no screen fills. It ticks from the first date the host gave (the printed date, the invitation's start or
  the automatic opening), and the cards of the events list show the date of the automatic opening when there is no
  printed one (`scheduledOpenAt` in the list answer).
- **After creating an event** (#704). The screen is a short "what next": a line saying nothing is required, "Date of the
  event" with a "Choose the date" link while no date is set, the optional logo, then "Later" or "Continue". The logo's
  purpose is said once.
- **A clearer creation form** (#706). The field that is the end of the event's web address is named "End of the link",
  and the preview shows the whole link, labelled "Event link". An optional "Date of the event" is asked. Every template
  card says "Photos approved before they go on screen" or "Photos straight to the screen", so two cards can be compared,
  and the create button stays at the foot of the window instead of below six tall cards.
- **The events list** (#708, #721). "New event" is a button (here and on the client's page), an event's name is
  underlined, the logo appears once, the storage line is hidden while it is 0, and a draft's card no longer offers
  "Moderate" or "Open the screen" (the owner keeps "Test my event", "Open to guests" and "Archive").
- **Guests page** (#705). The heading counts the whole list (it said 0 above 12 names on an ended event); the people
  seen in the last five minutes are given as a separate "here now" figure while the evening is live. "Withdraw access"
  is a quiet button; it still asks to confirm.
- **A draft says its link does not work yet** (#712). The "To join the evening" card shows "This link and QR code will
  only work once the evening is open to guests", or the scheduled date, on screen and not in print.
- **The home of an ended evening leads with the memories** (#719). Its tiles are the album, the best-of, the photo book
  and sharing; the join card becomes one sentence with a link to "QR code and link"; photos still waiting get a warning
  that they will not be in the album, with a link to moderation; and the guided tour skips the QR step.
- **The event menu is reachable** (#716, #692). On a laptop-height window the full menu scrolls with the page, so
  "Settings" and the last group are no longer cut off inside it. When the menu is folded to its glyphs, resting the
  mouse on one shows its name beside it after 250 ms (at once from the keyboard), repeating the badge's sentence.
- **The invitations workshop** (#714). An invitation that is not switched on says so once, "Switch off" is a quiet
  button, the invitation address starts at its beginning when focused, and the workspace is tall enough not to cut a
  drawer.
- **One name per thing in the console, in seven languages** (#721). Rehearsal is "Test my event" everywhere, the print
  kit is "Cards and poster", the album pages are named by action ("Album to download", "Share the album"), the list of
  photo ideas is "Photo missions" and the timed one "Timed challenge" (the guests and the wall still say "Photo
  challenge"). The settings hint reads "Date and time, who sees the photos, screen".
- **The wall remote** (#723). After a pause the hint says how to start again: "Tap the button to start the wall again.
  Announcements still show."
- **The wall's owner is told the keys** (#697, #707). For 8 seconds after the wall opens, once per tab, a line reads "F
  full screen, R settings, ? help". The control bar stands above the caption row, so at 1366 x 768 it no longer covers
  the caption or hides the name.
- **A moderator on an organiser's page is told so** (#718). By its address they got "this page does not exist"; they now
  read "This page is for the party’s organiser only." On a box without push keys, the host's console no longer logs a
  404 on every page of the replies; see the behaviour changes.

### Operators

- **An "Activation" card** (#684). At the top of the operator console's front page, with a period of "Last 30 days",
  "Last 90 days" or "All time": accounts created and how many created an event, events created and how many received a
  first photograph from a guest, reached the finished threshold, or had their album shared or exported. Counts from
  tables the product already writes; no analytics tool, no cookie, no new data. `GET /api/site/activation`.
- **A "Diagnostic" card** (#687). Under it, `GET /api/site/diagnostic` says for ffmpeg, voice messages, HTTPS, the
  public address, the microphone on guest pages, push, e-mail and the Telegram bot whether it works ("OK"), is missing
  ("Missing") or switched off ("Off"), with a sentence on what breaks and what to set. States only: no host, address,
  key or token is shown, nothing is probed per request.
- **"Delete for good" a client** (#667). On a client's page, a new card deletes the client at once with every event,
  photograph, video, guestbook, book and archive file it holds, the signup request that opened it, and the
  accounts that were only this client's (an operator, an account of another client or one that holds something
  elsewhere is kept). It needs the operator's step-up confirmation, the client's name typed in the dialog, and can send the
  host one mail ("Tell the host", ticked by default). An event under a purge hold refuses the whole act.
- **The hosts' feedback page** (#671). With `HOST_FEEDBACK=on`, "Hosts’ feedback" lists what was written and lets the
  operator mark a published one; `FEEDBACK_NOTIFY_EMAIL` sends a mail when one arrives or a published one is taken back.
- **`SIGNUP_DISK_HEADROOM_CLIENTS`** (#663). The 4 of the disk guard that 3.21.2 fixed is now a setting (1 to 1000).
- **Secrets are generated with `openssl rand -base64 48`** (#678), so a Docker host needs no Node. `compose.yaml` and
  `.env.example` say so; the docs `README.md`, `docs/INSTALL.md` and `docs/FEATURES.md` follow, and `docs/FEATURES.md`
  now describes the wall remote, "Remove from screen", the preparation list, host feedback, scheduled announcements, the
  timed challenge, the host's brand and the operator's deletion.
- **Session cookie only on `/api`** (#679). `es_session` is no longer set on the app's files and pages, only on `/api`:
  a late asset request could put an old session id back during a sign-in and cause a spurious sign-out. It also saves a
  session read and write per asset.
- **A "Last photo" column in the clients table** (#691). When the newest photograph still in a client's albums arrived,
  or "None". Rehearsal photos are not counted; a clip counts once transcoded. `usage.lastPhotoAt` in
  `GET /api/site/clients`, still content-free.
- **The Clients page starts with the clients** (#710). "New client", then the list, then the "Activation" and
  "Diagnostic" cards, instead of the cards, whose optional checks show "Missing", above the list.
- **The access log says why a request was refused** (#729). A refusal's error code (the one the client already gets in
  the body, never its details) is added to its access line, so a `POST /api/events 400` can be explained from the log.
  Responses are unchanged; `docs/SECURITY.md` and `docs/ARCHITECTURE.md` say so.

### Dependencies and security

- **Brand uploads have a slot and a deadline** (#681). `PUT /events/:slug/logo` and `PUT /events/:slug/venue-photo` kept
  up to `MAX_UPLOAD_BYTES` in memory with no body deadline and no concurrency limit, so slow uploads could hold the box's
  memory. They now share a pool of 4 uploads box-wide and 2 per event, separate from the guests' pool, and obey
  `UPLOAD_BODY_TIMEOUT_SECONDS`: `429 upload.busy` with `Retry-After: 2`, or `408 upload.timedOut`, translated in the
  seven languages.
- **Guest identities are capped and their creation is limited** (#683). Anyone with a join code could create unlimited
  guests through `POST /api/join`, each one making every wall re-read its playlist. `MAX_GUESTS_PER_EVENT` caps them, an
  address may create at most 500 an hour per event (`429 rate.limited`), and `guest.joined` no longer reaches the public
  wall stream, only the host's console. Revoking a flood frees the seats, and `docs/OPERATING.md` says how a host
  recovers.
- Dependencies: the production group (#633), the development group (#634) including vite 8.4.0 (#636) and
  `@testing-library/jest-dom` 8.0.0 (#635), and the GitHub Actions group (#637). `sharp` 0.35.6 is named as the installed
  version in `docs/SECURITY.md`.
- **Invitation mails leave out an event name that looks like a link or a phone number** (#677). The mail that invites
  someone to moderate or to a space prints the name the inviter typed, from the box's own sender. With open signup, a
  name like "Payment refused: call 01 23 45 67 89" would have been delivered to any address. A name holding a scheme,
  `www.`, an `@`, a dot between letters or nine digits or more is now replaced by "an event" or "a space" in the
  sentence, in the seven languages; the link still opens the right event. Two false positives are accepted: `St.Louis`
  and three years in a row.
- **Failed Telegram binds are limited** (#680). The command that binds a Telegram group to an event let anyone guess
  join codes with no limit, and its reply gave the guess away. Failed binds are now counted in memory, at 5 an hour per
  sender, 5 per conversation and 1000 for the whole bot; past a budget the reply is the one for an unknown code, in no
  language, with no lookup. A flood from about 200 accounts could therefore delay every host's bind for up to an hour;
  the log shows it (`channel.bindThrottled`, never with the code).

### Under the hood

- Documentation: ADRs 0023 (wall remote), 0024 (the carton) and 0025 (hosts' feedback), a refreshed roadmap (#673) and
  README screenshots (#662).
- Flaky end-to-end tests were diagnosed and fixed (#675, #679, #688), with a new offline-language journey (#688), a challenge's countdown re-reads the clock when it starts
  (#676), and a slow translation test was sped up (#655).
- The hosted instance's settings are now under test: the host journeys run with them
  (`tests/e2e/fixtures/hostedProfile.ts`), after a signup on 06/12 got nine `400` on `POST /api/events` from the
  "Address" field that `ALLOW_CUSTOM_SLUGS=false` refuses, which no test exercised (#729).
- The repository shows a Ko-fi sponsor button (`.github/FUNDING.yml`) (#690).

### Behaviour changes to check before upgrading

- **Four migrations**: 046 (`event_wall_remote`, and `event_announcements.ended_at`), 047
  (`event_preparation.invitations_declined_at`), 048 (the language `CHECK` of `guest_invites` and `signup_requests`
  widened to `nl` and `pt`, those two tables rebuilt with every row copied, and a `clients.mail_locale` column filled from
  `locale`) and 049 (the tables `host_feedback`, `host_feedback_asks` and `host_feedback_mailed`). Nothing existing is
  lost. Back up before upgrading, as for any release.
- **Five new settings, none required.** `SIGNUP_DISK_HEADROOM_CLIENTS` defaults to 4 (the 3.21.2 rule) and
  `MAX_GUESTS_PER_EVENT` to 10000. `HOST_FEEDBACK` is `off` unless set; `on` requires `SITE_ADMIN=on` and
  `HOST_FEEDBACK_SITE`, or the boot is refused. `FEEDBACK_NOTIFY_EMAIL` is optional and needs `SMTP_URL` and `MAIL_FROM`.
- **A new device can be refused** with `409 event.guestsFull` above `MAX_GUESTS_PER_EVENT` guests, and one address is
  limited to 500 new guests an hour per event.
- **`es_session` is only set under `/api`.** A reverse proxy rule or a monitoring check that read that cookie on `/` or
  on a static file will no longer see it.
- **Brand uploads can answer `429` or `408`** where they used to wait without limit.
- **`POST /api/join` answers `404 event.notOpenYet` for the code of a draft.** It used to answer `event.notFound`, the
  same as for any unknown code. It now tells a guest holding a draft's code that the event is not open yet, and gives
  the opening time (`details.opensAt`) when the host scheduled one; no name, no slug, no cookie. An unknown, closed or
  archived code, a taken-down draft, a suspended client and a revoked device still get the identical `event.notFound`.
  The cost is accepted on purpose: whoever holds or guesses a draft's code learns that it exists (codes are 32^6 values
  behind the per-address join limit). A script or a monitor that expects `event.notFound` there must accept the new
  code ([docs/API.md](docs/API.md)) (#722).
- **`GET /api/push/key` answers `200 { "publicKey": null }` when push is off**, instead of `404 push.disabled`, so a box
  without VAPID keys no longer fills the browser console. It still answers `401` without a session (#718).
- **Guests will notice three small changes**: "Not your event?" asks to confirm (#724), the people counter of a
  household link starts at the household's places, so a guest who taps "I’m coming" and "Send" without looking reports
  them all (#727), and the guest's privacy notice is folded, with the acknowledgement still required (#694).
- Details in [docs/UPGRADING.md](docs/UPGRADING.md#upgrading-to-322).

## [3.21.2] - 2026-12-04

Cut from the tag `v3.21.1`, not from `main`: it carries one fix and nothing else merged since (#664). This is a patch
release: with `SIGNUP=open`, signups no longer wait for the operator as soon as a box has a handful of clients. No
migration, nothing to set.

### Operators

- **`SIGNUP=open` opens accounts again on a box with more than a few clients** (#664). The disk guard asked the media
  disk for `MIN_FREE_DISK_BYTES` plus 5 GB for every client with an event not yet purged or created in the last 30 days,
  plus 5 GB for the newcomer. The free space already lacks what clients have stored, so this set every client's full
  room aside at once: on the hosted box (52 GB of media holding 0.6 GB of photographs) every signup past the eighth
  client was held under "Held requests" in "Signups", and `open` behaved like `review`. The media disk now needs
  `MIN_FREE_DISK_BYTES` plus 20 GB, room for four clients to fill their 5 GB at once, **whatever the number of
  clients**. Each client stays capped by its `NEW_CLIENT_*` ceilings, and the upload guard still refuses photographs
  under `MIN_FREE_DISK_BYTES`. When requests start to wait for lack of space, grow the media disk
  ([docs/OPERATING.md](docs/OPERATING.md)). The database's disk still only needs `MIN_FREE_DISK_BYTES`.

### Behaviour changes to check before upgrading

- With `SIGNUP=open`, a box whose media disk has less than `MIN_FREE_DISK_BYTES` plus 20 GB free now holds every signup,
  even with a single client (it used to open the first ones down to `MIN_FREE_DISK_BYTES` plus 5 GB). A box with more
  free space opens accounts whatever its number of clients. No migration (the last is still 045), no new environment
  variable.

## [3.21.1] - 2026-12-02

Everything merged to `main` after the tag `v3.21.0`: pull requests #611 and #612. This is a patch release that closes
four dependency advisories; nothing else changes. No migration, nothing to set.

### Dependencies and security

- **`minimatch` 11.0.5 → 11.0.10 in the image** (#612). The copy the album ZIP export loads (through `archiver` and
  `readdir-glob`) was in range of GHSA-cf2h-pxjq-68xw (high), GHSA-hqmv-qgp3-jx75 and GHSA-c859-jr93-m5j4. None of the
  three is reachable in EventSlide, which never builds a glob pattern (see
  [docs/SECURITY.md](docs/SECURITY.md#144-minimatch-and-brace-expansion-in-the-production-tree-and-still-not-reachable));
  the update closes the alerts rather than a live hole. The `minimatch` override now asks for `^11.0.9`.
- **`cross-spawn` 7.0.6 → 7.1.2** (#611), for GHSA-ghv9-86vm-4v8m (command injection on Windows). It is a development
  dependency only: it is not in the published image.

### Behaviour changes to check before upgrading

- None: no migration (the last is still 045), no new environment variable, nothing to change before upgrading.

## [3.21.0] - 2026-12-02

Everything merged to `main` after the tag `v3.20.0`: pull requests #597 to #609 (13 pull requests: the invitation page
as #597, its practical information as #598 and #599, signup in one mail as #601 and #603, the preparation checklist and
the dress rehearsal as #600 and #606 to #608, removing a photo from the screen as #602, #604 and #605, and a test fix
as #609). This is a minor release about the days before the party: the invitation says more, an account opens with one
mail, and a host can check everything, photo included, before the first guest arrives. Two migrations, 044 and 045,
applied at start-up. No new setting.

### Guests

- **A warmer invitation page** (#597). The page a guest opens from an invitation reads like a card: the names, the date
  and the place set out as on paper, and the "Will you be there?" block drawn as part of it.
- **The programme and the practical information on the invitation** (#598, #599). When the host gives the moments of the
  day a time or a place, the invitation shows a "Programme"; below the host's words, "Practical information" blocks
  (dress code, where to stay, getting there and parking, children, gift list) with an optional link, shown as the
  site's name. If the host asks for it, the address appears only after "I’m coming" (or "Maybe"), while replies are
  open; once they close, everyone sees it.

### Hosts and moderators

- **Practical information and a programme** (#598, #599). On the "Invitations" page, the "Practical information" drawer
  takes up to six blocks; in "Guests’ replies", each of "Several moments" gets a day, a time and a place; and "Show the
  address only to guests who answer “I’m coming”" keeps the address of a link that circulates for the guests who reply.
  The e-mail and the printed card keep the address.
- **Signup in one mail** (#601, #603). On a box with `SIGNUP=open`, the page reached from the confirmation mail now asks
  for a name and a password and opens the space at once ("Confirm and open my account"): no second mail to wait for.
  "I would rather get a link by e-mail" keeps the old way; `review` mode is unchanged.
- **A preparation checklist** (#600, #606, #607). A draft event's page shows "Preparation": choose the look, choose who
  sees the photos first, print the QR code, open the wall on a screen, send a test photo, invite a moderator. Each line
  is ticked from what the box knows (a changed look, a moderator who joined, the wall open on a screen, the test photo
  shown on it) or by a click on "Keep this one" / "Keep this setting"; the card folds once everything is done or the
  event starts.
- **"Test my event"** (#606, #608). A dress rehearsal: the host scans a one-time QR code with a phone, sends a photo,
  sees it in moderation and on the wall, then confirms or abandons. The test photo and the test guest are never in the
  gallery, the archive, the photo book, the statistics, Telegram or a notification, and are erased at the end, after 20
  minutes, or when the event opens. A draft's wall exists only while a rehearsal is open. In a live event with automatic
  publication, the host is warned that the test photo will be on the public wall.
- **"Remove from screen"** (#602, #604, #605). The event page and the phone moderation console show the last four photos
  on the wall, each with a "Remove" button: one tap takes it off every screen, with ten seconds to "Undo". On the wall,
  for the owner, X hides the photo on screen and Z puts it back within ten seconds. Remove hides (the photo stays in the album); "Undo" does
  nothing if someone else refused or hid the photo meanwhile.

### Under the hood

- A component test that failed on `main` once while green on its pull request no longer depends on the order of its
  clean-up (#609).

### Behaviour changes to check before upgrading

- **Two migrations**: 044 (`guest_invites.practical_info` and `address_after_reply`) and 045 (the `event_preparation`
  table, an `is_test` column on `photos` and `guests`, and the photo-digest index rebuilt to leave test photos out).
  Nothing existing is rewritten. Back up before upgrading, as for any release.
- **The confirmation mail of an `open` signup** now says to choose the password on the page; a link still in an inbox
  from before the update opens the new form. Details in [docs/UPGRADING.md](docs/UPGRADING.md#upgrading-to-321).
- **The wall of a draft event** answers only while a rehearsal is open; otherwise it is the same "not found" as before.

## [3.20.0] - 2026-11-30

Everything merged to `main` after the tag `v3.19.0`: pull requests #584 to #586, #588, #589 and #591 to #595 (10 pull
requests: the mails to the host as #584, #586, #588, #589 and #591 to #594, a fix of self-service signup as #595, and
the README as #585). This is a minor release with one theme: the box now writes to the people who run events on it,
never to their guests. Every mail needs a working mail relay (`SMTP_URL`); a box without one sends nothing and
behaves as before. One migration, 043 (`host_announcements`), applied at start-up. No new setting.

### Hosts and moderators

- **A warning before the guests' replies are erased** (#584). Seven days and one day before the replies of an event
  are erased, its owners get a mail with the date and the number of replies, so the caterer's list can be downloaded
  in time. It cannot be switched off, like the warning before an album is deleted.
- **Security mails** (#586). Changing or resetting the password, turning two-step verification on or off, renewing the
  recovery codes, an account switched off or back on by the operator, and an account deleted (by the operator or by its
  owner) each send one mail to the account. The first five carry a link to the password-reset page, for when it was not
  you. They cannot be switched off.
- **Mails about the replies** (#588). A reminder three days before the deadline while households of the guest list have
  not answered, a summary once the deadline closed the replies (adults, children, menus, diets counted), and a notice
  when every place is taken. On the "Replies" page, "Get a summary by e-mail (at most one a day)" adds a daily summary,
  event by event. Figures only: no guest's name, diet or message is ever in a mail.
- **Mails about the life of an event** (#589). An archive, a photo book or a highlight film that is ready, or could not
  be made, when it took more than two minutes; twelve hours after the event closes, its figures and the day its album will
  be deleted; the wall about to close within 24 hours; an invitation to moderate accepted.
- **When they leave** (#584, #588, #589). The mails of the periodic checks (the warning before the replies are erased,
  the reply mails, the event's figures, the wall closing) leave between 08:00 and 21:00 in the invitation's time zone,
  the daily summary from 09:00; a notice that came too late to be useful (after an update, for instance) is dropped
  rather than sent. The security mails, the long-job and accepted-invitation mails and the operator's mails leave at
  once.
- **"Security and e-mails"** (#591). The account menu entry is renamed, and the page has an "E-mails" section with two
  switches, "Guests’ replies" and "Life of your events", on by default. The entry also shows on a box with a mail relay
  but no two-step verification key.

### Operators

- **"Tell the host"** (#593). The dialogs that take down a photo, a guestbook message or an event, and those that
  suspend, resume or end a client's engagement, carry "Tell the host" (ticked) and "Reason for the host", separate from
  the reason written to the log. The mail names the event, the day and your reason, never the content; with
  `OPERATOR_CONTACT_EMAIL` set, the host can answer it.
- **Announcements to hosts** (#594). A new "Announcements" page of the site console writes one mail to every owner of a
  space, once per address: a change of terms, of a sub-processor, the end of the service. It asks for the second factor,
  refuses the same words twice within ten minutes, and sends by batches within `MAIL_FOLLOWUP_MAX_PER_DAY`.
- **Signup in `open` mode no longer waits for you** (#595). In 3.19.0 the disk guard asked every disk for 5 GB per
  client, the database's included, so on a box whose database has a small volume of its own every signup was held for
  approval. The room a client is promised is now counted on the media disk only; the database's disk keeps
  `MIN_FREE_DISK_BYTES`.

### Under the hood

- An end-to-end journey and an integration test on the real container cover these mails, whose rules ADR 0019 (added
  in 3.19.0) records (#592), and an end-to-end check of the operator console that failed one run in five is fixed
  (#593). The README describes the hosted instance's signup (#585).

### Behaviour changes to check before upgrading

- **One migration**, 043 (`host_announcements`): two new tables, nothing existing is rewritten. Back up before
  upgrading, as for any release.
- **With a mail relay, the box starts writing to its hosts** after the update. `HOST_MAIL_NOTICES=off` stops the
  follow-up mails for the whole box; the security mails, the warning before the replies are erased and the operator's
  mails are not stopped by it. `MAIL_FOLLOWUP_MAX_PER_DAY` caps the day's mails that can wait: set it under your
  relay's daily quota. An account whose address does not exist will make the relay bounce. Details in
  [docs/UPGRADING.md](docs/UPGRADING.md#upgrading-to-320).
- **An existing script that calls the operator routes** (take-downs, suspend, resume, offboard) now writes to the host
  unless it sends `notifyHost: false`.

## [3.19.0] - 2026-11-27

Everything merged to `main` after the tag `v3.18.0`: pull requests #563, #565 to #567 and #569 to #583 (19 pull
requests: self-service signup as #575 to #582, the groundwork of the mails to the host as #583, three fixes of the
replies pages as #565, #566 and #572, two documentation and two test or CI changes, and three dependency updates).
This is a minor release with one theme: anyone can create an account, if the operator allows it. Signup is off unless
the operator sets `SIGNUP`, and a self-hosted box stays by invitation. Three migrations, 040
(`household_named_replies_unshown`), 041 (`signup_requests`) and 042 (`host_mail_notices`), applied at start-up. Six
settings are new in `.env.example`, all optional.

### Hosts and moderators

- **"Create an account", when the operator opens it** (#575, #576, #578, #579, #581, #582). With `SIGNUP` set, the
  sign-in page shows "No account yet? Create an account". The form asks for an address and the "Name of your space",
  and optionally the occasion and the date. A link valid 24 hours waits in the inbox, and the address is confirmed
  only when "Confirm my address" is pressed (a mail scanner that opens the link confirms nothing). The account then
  opens at once (`open`) or after the operator's approval (`review`), and the invitation mail lets you choose your
  password. The form answers the same whether or not the address already has an account. The first owner of a new
  space gets one welcome mail, with the link to the guides and the operator's contact address.
- **The replies pages, as seen on the 3.18 demo** (#565, #566, #572). The guest page preview keeps the phone at its
  own size instead of stretching it; the "Replies" page widens on a large screen; the "Caterer" panel lays its rows
  out in two columns and names each menu once with its count; a reply named as its household greets and signs as the
  household, and can no longer tick "Show my first name to the other guests"; and the table and the recap of a reply
  are fixed.

### Operators

- **Self-service signup, off by default** (#575, #577, #578, #580, #581). `SIGNUP` is `off`, `review` or `open`. In
  `review` each confirmed request waits on the new "Signups" page of the site console, under "To approve", for an
  "Approve" or a "Refuse" (with a neutral mail to the person, ticked by default). In `open` the account opens as soon
  as the address is confirmed, unless the free disk space is short: the request is then held for you ("Held
  requests"). `SIGNUP_MAX_PER_DAY` (50) caps the confirmation mails the box sends in 24 hours,
  `SIGNUP_RATE_LIMIT_PER_HOUR` (10) the requests per IP address and per hour, and `SIGNUP_NOTIFY_EMAIL` gets at most
  one mail an hour, with neither address nor name, when accounts were opened or requests wait. A request is erased
  within 60 days; the audit log records `signup.approved`, `signup.refused`, `signup.expired` and
  `signup.dailyCeilingReached`, never the address. ADR 0018 gives the reasoning, and
  [OPERATING.md](docs/OPERATING.md#self-service-signup) the details.
- **The groundwork of the mails to the host** (#583). ADR 0019, two settings (`HOST_MAIL_NOTICES`,
  `MAIL_FOLLOWUP_MAX_PER_DAY`), each account's two switches (`GET` and `PUT /api/me/mail-preferences`) and
  `features.hostMail` in `/api/about`. **Nothing is sent by this version**: the mails themselves come in a later one.

### Under the hood

- The ZAP coverage check names the token pages' route the way the server logs it now (#567); a welcome page test no
  longer depends on timing (#569); the release notes, the CHANGELOG and `docs/UPGRADING.md` name the interface in
  English (#573, #574).

### Dependencies and security

- The development group (10 updates, #563), the production group (4 updates, #570) and `fontkit` 3.0.0 (#571).

### Behaviour changes to check before upgrading

- **Three migrations.** 040 (`household_named_replies_unshown`) withdraws the "Show my first name to the other guests"
  ticks that 3.18.0 stored for replies named as their household, which showed the first word of the household's name
  among who comes. 041 (`signup_requests`) and 042 (`host_mail_notices`) add tables and four columns and rewrite
  nothing. Back up before upgrading, as for any release.
- **Six new settings, all optional**: `SIGNUP`, `SIGNUP_MAX_PER_DAY`, `SIGNUP_RATE_LIMIT_PER_HOUR`,
  `SIGNUP_NOTIFY_EMAIL`, `HOST_MAIL_NOTICES` and `MAIL_FOLLOWUP_MAX_PER_DAY`. Left unset, nothing changes. **A
  malformed value of any of them refuses the boot**, even with `SIGNUP=off`; a blank value counts as absent.
- **`SIGNUP=review` or `open` is refused at boot (exit 78)** without `SITE_ADMIN=on` and a mail relay (`SMTP_URL` and
  `MAIL_FROM`).
- **Your reverse proxy must not log `/signup/confirm/*` or `/api/signup/confirm/*`**, which carry a one-time token, as
  for `/invite/*`. See [Upgrading to 3.19](docs/UPGRADING.md#upgrading-to-319).

## [3.18.0] - 2026-11-25

Everything merged to `main` after the tag `v3.17.0`: pull requests #501, #504, #528 and #537 to #562 (29 pull requests:
the guests' replies as #537 to #554 and #556, the workshop's width as #544, the edge image as #555, the Invitations,
Appearance and settings pages as #557 to #560, two test fixes as #561 and #562, and three dependency updates). This is a
minor release with one theme and a tidy-up of the host's console: guests can answer an invitation (will they come, how
many, what they eat), the host follows the replies on a page of their own, and the Invitations page, the new
"Appearance" page and the settings page are redrawn around what the host is doing. Four migrations, 036 (`guest_rsvps`),
037 (`guest_households`), 038 (`push_subscriptions`) and 039 (`rsvp_absent_notes`), applied at start-up. Five settings
are new in `.env.example`, all optional.

### Guests

- **Answering an invitation** (#539). When the host asks for replies, the invitation page (`/i/…`) shows "I’m coming", a
  "Maybe" if the host offers it, and "I can’t make it", then a name, the number of people (adults and children
  apart when the host asks), an allergy or diet and a word. No account, nothing to install. The guest keeps a private
  link to their own reply on the phone, can change it or erase it from the same page, and is told when the replies are
  closed (the deadline, or by hand) or when the places are gone.
- **More to answer, when the host asks** (#542, #543, #550, #551). Names of the people who come along, a choice of menus
  (one per person), up to three questions of the host's own (free text or a choice), the moments of the party the guest
  comes to (up to four), and a box "Show my first name to the other guests" that is unticked by default. When the
  places are limited and gone, a "yes" is kept on a waiting list and says so; it takes no place until the host
  promotes it.
- **A family answers once, from its own link** (#546, #548). A household invited by the host opens
  `/i/<invitation>#f=<token>`: "Hello Martin family · 4 places kept for you", the name already filled in, the
  places as the ceiling of the counter, one reply for everyone, changed rather than added when sent again. The secret
  sits after the `#`, so it is never in a request or a log, and the page removes it from the address bar.
- **A word for those who cannot come** (#554). A guest who answered "I can’t make it" can "Leave a note in the guestbook" when the host allows it. The word always waits for the host's approval, whatever the moderation mode, and goes
  with the reply when it is erased.

### Hosts and moderators

- **A "Guests’ replies" panel and a "Replies" page** (#540, #541). The host switches the replies on, sets a
  deadline, closes and reopens by hand, and chooses what is asked, saved as it is chosen. The page shows who comes (adults
  and children), the "maybe", the refusals, the replies as a table that folds into cards on a phone, the latest
  ones, "Add a reply" for a guest who answered by telephone, a correction and a deletion. It updates when a
  reply arrives, and the menu entry carries the number of new replies. The date the replies will be erased is written on
  the page. "At most per reply" is now typed, between 1 and 10, instead of picked from a list (#556).
- **For the caterer** (#545). A "Caterer" panel (adults, children, menus with their counts, diets), a spreadsheet limited
  to those who come with a last "Total" line, and "Print the list", a plain sheet for the kitchen. The diets are
  health data: the page says so, and only the host sees them.
- **A guest list with personal links and a guided reminder** (#546, #547, #549). "Guest list" holds the households
  (name and places; "Paste a list" takes `Name ; places` lines), each with a link to copy or change. "Remind the N who have not replied"
  walks through the households without a reply, with a message ready in WhatsApp, SMS or e-mail, opened in the host's own
  application with no recipient. "One card per household" prints one card per household, each QR being that household's
  link.
- **Who comes, moments, places** (#543, #550, #551). A "Who is coming" setting shows the guests a count or up to three first
  names (only those who agreed, never a refusal, a diet or a word); up to four moments with their own figures and
  households invited to some of them only; a number of places, the waiting list apart, and a hand-made promotion.
- **"Browser notification"** (#552, #553). On the "Replies" page, a box asks the browser to say "3 new replies" when guests answer, on the phone or the computer, even with the page closed. It exists only when the operator
  has set the keys (see Operators); nothing but the count and the event's address travels. On an iPhone, EventSlide must
  first be added to the home screen.
- **The Invitations page, the card first** (#557). The screen is the card: "The text", then "The look" with the
  designs and a row of six colours ("+6" opens all twelve), and two doors under them, "Guests’ replies" and
  "Share and print". Each opens a panel in place of the left column, never over the preview, which stays in view
  on a laptop; the panel is in the address, so a reload or "Back" comes back to it. The replies are grouped in the
  panel.
- **A new "Appearance" page** (#558). Under "Get ready", and for the owner only, it replaces the accordion of the
  settings page: the logo and the venue photograph first, side by side; the ambiances as cards, each with its name in its
  own face, a sentence and who it suits ("Custom" leads to its editor); a row of four colours; the welcome message;
  "Details of the room’s screen" folded; and a preview that stays in view (a strip on top on a phone, "View larger"). The settings page keeps a line that leads to it.
- **The logo is asked right after the event is created** (#559). "Create the event" now leads to a small screen with
  the logo field, "Later" and "Continue"; and the "Now" card of a draft event gets a step "Add your logo" (owner only, while there is none).
- **A wider settings page, moderation as two cards** (#560). The page no longer stops at the width of a phone; selects and
  dates keep a sensible width. "Moderation" shows its two choices as cards, each with its effect in a sentence: every
  send waits for the host's approval, or arrives on the screen without it. The confirmation before the automatic mode is
  unchanged.
- **The invitations, the table cards and the photo book are wider** (#544), with the menu folded, so the preview is
  larger on a laptop.

### Operators

- **Browser notifications for the host, off unless you set three variables** (#552, #553). `VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (a `mailto:` or an https address). Make the pair once with `npm run push:keys`
  (in the image: `node dist/ops/scripts/generateVapidKeys.js`) and put the three lines in `.env` or a secrets manager:
  the private key is a credential. Setting only some of the three, or a public key that is not the private key's, is
  refused at start-up. `PUSH_ALLOWED_HOSTS` replaces the list of push services the box may call; leave it unset.
- **One new outbound connection**, only when a host turned the notification on: the push service of that host's own
  browser (Mozilla, Google, Microsoft or Apple), over https on port 443, to public addresses only, no redirect followed,
  10 seconds at most.
- **An edge image of `main`, for a test box** (#555). Every push to `main` now builds `ghcr.io/irony42/eventslide-edge`,
  tagged `main` and `main-<commit>`, signed, for `linux/amd64`. It is a separate package: the product image
  `ghcr.io/irony42/eventslide` is still published only by a release, and the edge one is never for production.

### Under the hood

- Two end-to-end tests that failed from time to time on the new pages now wait for what they depend on: the design tile of
  an invitation is clicked as a person would, not as a 1 px radio (#561), and the guest-reveal journey waits for the phone
  to see its photographs veiled before the reveal (#562). No product change.

### Dependencies and security

- **Production group** (#528): `better-sqlite3` 13.0.3 to 13.2.0, `express-rate-limit` 8.7.3 to 8.7.4, `nodemailer` 10.4.0
  to 10.6.0 and `react-router-dom` 7.18.5 to 7.18.6.
- **`vite` 8.3.6 to 8.3.8** (#504, build only) and the **`node:24-bookworm-slim` base image** moved to a newer digest (#501).

### Behaviour changes to check before upgrading

- **Four migrations**, 036 (`guest_rsvps`), 037 (`guest_households`), 038 (`push_subscriptions`) and 039
  (`rsvp_absent_notes`), applied at start-up. They add tables and columns and rewrite nothing that exists. Back up first:
  the migrations only go forward.
- **Five new settings, all optional**: `GUEST_RSVP_RATE_LIMIT_PER_MINUTE` (default 30), what one address may write to the
  replies per minute; `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`, which switch the host's browser
  notifications on only when all three are set (half of them is refused at start-up); and `PUSH_ALLOWED_HOSTS`, which
  replaces the default list of push services.
- **Replies are off until a host switches them on**, and an erasure is scheduled: replies are erased 30 days after the
  event closed or 60 days after the invitation's start, whichever comes first, whatever the purge hold says.
- **New public routes for guests**: `POST`, `GET`, `PUT`, `DELETE /api/i/<token>/rsvp` and `POST /api/i/<token>/absent-note`,
  limited per address (the setting above) and per invitation (300 a minute, fixed), with a body of 8 KB at most.
  They are the only public writes nobody is signed in for.
- **Hosts will find the console changed**: a "Replies" entry in the menu, a new "Appearance" page that takes the
  ambiance and colour out of the settings page, the logo asked after creation, the Invitations page redrawn.

## [3.17.0] - 2026-11-22

Everything merged to `main` after the tag `v3.16.0`: pull requests #531 to #534 (the printed cards' workshop as #531, the
invitations in three columns as #532, the photo book's own page as #533 and the event's pages around a menu as #534).
This is a minor release for the host's console: the event page, which had grown into one long column of seventeen
panels, becomes a home page and a menu with one page per subject, and the three pages where a host composes something to
print or send (the table cards, the invitations, the photo book) keep their preview in view at every width. No
migration, nothing to set.

### Hosts and moderators

- **The event's pages, around a menu** (#534). The event page was about seven screens long. It is now a home page that
  holds what the moment asks for (the "Now" card, the code and QR, the reveal and deletion bands, the storage
  used) and a menu beside every page of the event, in three moments: "Get ready" (QR code and link, Cards and poster, Invitations, Missions, Moderators), "During the party" (Moderation, Room screen, Announcements, Photo challenge, Guestbook, Reveal, Telegram, Guests) and "After the party" (Album, Best-of, Photo book, Shared album, Statistics), with "Settings" apart. The moment the event is in is marked "now" and never moves; the queue's
  entry carries the photos waiting. Every former panel has its own page and address (`/admin/events/<slug>/guests`,
  `/announcements`, `/best-of`…). Below 1024 px the menu folds to its icons; on a phone a tab bar at the bottom (Home,
  Get ready, Party, After) opens the list of each moment. The settings, statistics, print and invitations pages sit under
  the same menu; the moderation console keeps the whole screen. A moderator's menu holds only what is theirs.
- **"Delete the event" moved to the album's page** (#534), under the download and the storage, where the archive
  that gates it is.
- **The table cards and poster in a workshop** (#531). A bar of five entries (Design, Text, Photo, Colours, Print) opens one short panel at a time beside the card, which stays in view at every width; "One card / The sheet" shows the card large or the whole sheet with its cut marks, and "Print" is always in the toolbar. The
  card's colour, the QR's ink and the logo sit together, so the contrast is judged at once. The photograph can be dragged
  on the card to frame it (the sliders remain). On a phone the card is pinned on top and the five entries are a bar at the
  bottom. The printed sheet is unchanged.
- **The invitations in three columns** (#532): the text common to every format on the left, the preview in the middle
  ("Printed card", "Image to share", "E-mail" and a new "Guest page", what a guest sees at the link),
  and on the right only the options of the chosen format with its action. The text saves itself as it is typed
  ("Saving…", "Saved"; there is no "Save" button any more) and every preview follows it at once;
  the model, colour and photograph moved to the left, shared by the card and the image. The link's state and its actions
  sit at the top of the page.
- **The photo book on its own page, with the book open beside its settings** (#533). The double page, previous and next,
  a strip of the pages, and "N pages · M photos · X style" change with each option a moment later: the title on the
  cover, the names and captions under the photographs, the guest book's pages, the selection's length. The preview is
  planned by the same code as the PDF, from the published photographs, and says that the final layout is made at the
  creation. On a phone one page at a time, with "View larger".

### Under the hood

- The photo book's slots and contents lines moved from the PDF drawing into the domain, where the preview reads them too
  (#533).
- Each moderator invitation journey invites its own address, so the repeated end-to-end runs no longer meet an account
  another journey created; the photograph's drag and every card design have their tests (#534).

### Behaviour changes to check before upgrading

- No migration (the last is still 035), nothing to set in `.env`.
- **A new read route for moderators**, `/api/events/:slug/book/preview` (a `GET`): the plan of a book for the given options,
  written nowhere, refused like the book itself (`403`, `503`, `409`, `413`). It reads the whole album at each call and
  has no rate limit of its own beyond the session's.
- **Hosts will find the event page changed**: the panels moved to pages of the menu, the deletion of an event to the
  album's page, and the invitations' text saves without a button.

## [3.16.0] - 2026-11-21

Everything merged to `main` after the tag `v3.15.0`: pull requests #519 to #527 and #529 (10 pull requests: the README
for 3.15 as #519, fifteen designs for the printed table cards as #520, and guest invitations as #521 to #527 and #529).
This is a minor release with two themes: the printed table cards and poster come in fifteen designs, and a host can now
invite guests before the party, by e-mail from their own mailbox, on a printed card or as an image to share, all leading
to an invitation page that becomes the way into the wall on the night. One migration, 035 (`guest_invites`), applied at
start-up. One setting is new in `.env.example`, optional.

### Guests

- **An invitation page, `/i/…`, opened from the link or the QR of an invitation** (#522). Before the party it shows the
  title, when (in the venue's time zone, with the guest's own time on a second line when it differs), where with an
  "Directions" link to OpenStreetMap, the host's words, and "Add to my calendar", which saves a calendar file made in
  the browser. Once the host opens the evening, the same page shows "Join the photo wall"; the wall's join code is
  never given before. After the evening it keeps only the title and the date: the address and the words are no longer
  served. A changed or switched-off link, an archived or taken-down event all answer one "This invitation is no longer available". No account, no cookie, nothing asked. The page wears the event's colour and speaks the invitation's
  language; "Report this invitation" leads to the operator's contact.

### Hosts and moderators

- **An "Invitations" page next to the printed cards** (#523). The host fills the invitation once: title, start and
  end, the time zone (taken from the browser on the first save, changed only on purpose), place, address and a word of up
  to 500 characters, and its language. "Switch the invitation on" gives it a link and a QR; the link can be copied, viewed
  as a guest, changed (the old link and printed QR codes stop working, after a confirmation) or switched off. Only the
  owner opens and changes it; a moderator does not see the page.
- **Printed invitations in six designs** (#524, #525, #529): Essentiel, Ticket de caisse, Souvenir, Billet, Carte
  d'embarquement and Guirlande, four A6 cards or two A5 cards per A4 sheet, with the address printed, a short word of
  140 characters (the full word is on the page), the QR and the link in plain text. Colour and photograph as on the table
  cards; the photograph never leaves the browser.
- **An image to share** (#526, #529): the same card on a square (1080 × 1080) or story (1080 × 1920) ground, made in the
  browser. On a phone "Share" opens WhatsApp, Messages, Instagram… with the image and the text, and copies the text
  in case the app drops it; elsewhere "Download the image" and "Copy the text". The address is hidden on the image
  unless the host ticks it.
- **An e-mail sent from the host's own mailbox** (#527). EventSlide prepares the subject and the message, the host edits
  them if they wish, and "Open in my mail app" opens their mail program; EventSlide sends nothing and keeps no
  address. A message too long for a mail link is cut with "more on the invitation page", the link always kept.
  The mail carries the address (it goes to the guests the host chose); the image does not unless the host ticks it.
- **Fifteen designs for the printed table cards and poster** (#520): Essential, Classic, Till receipt, Comic strip, Magazine, Keepsake, Postcard, Ticket, Boarding pass, Disposable camera, Poster, Confetti, Seventies, Night and Garland, shown as live thumbnails of the host's own card. The host sets the title, the headline,
  a note, the date and place, a table number, a photograph and its framing, the colour (event, eleven swatches or any
  colour) and the three steps. The A5 now prints as two portraits on a landscape A4. Nine OFL font families (about
  570 kB) are bundled and loaded by this page only.

### Operators

- **One new optional setting, `GUEST_INVITE_RATE_LIMIT_PER_MINUTE`** (default 200 per client address), the budget of the
  public invitation page, sized like the join endpoint for guests behind one venue's Wi-Fi (#522).
- **A new public route family, `/i/<token>` and `GET /api/i/<token>`** (and `/logo`). It is never indexed, sends no
  referrer, is not cached, and the token is masked in the access logs. An invitation's token is stored in the clear,
  on purpose: the host must be able to show the link again (ADR 0016) (#521, #522).

### Under the hood

- The README and its screenshots for 3.15 (#519).
- Shared e2e helpers: the QR decoder now reads only a still, whole capture; invitation journeys on chromium-desktop and
  webkit-mobile, including the generated images compared with their preview (#524, #526, #529).

### Dependencies and security

- **`html-to-image` 1.11** (MIT, no dependency, no install step) draws the invitation image in the host's browser. It is
  loaded only when the image tab is opened; the guest pages and the wall never download it (#526).

### Behaviour changes to check before upgrading

- **One migration, 035** (`guest_invites`): a new table, one row per event, removed with its event. Nothing existing is
  rewritten. Back up first, as for any upgrade.
- **One optional setting**, `GUEST_INVITE_RATE_LIMIT_PER_MINUTE`; nothing to set otherwise. No invitation exists until a
  host activates one.
- The 3.14 request body of the photo book (`layout`, `showAuthors`, `showCaptions`) is still accepted in 3.16.

## [3.15.0] - 2026-11-20

Everything merged to `main` after the tag `v3.14.0`: pull requests #505 to #517 (13 pull requests: the settings page in
sections as #505, the photo book v2 as #506, #507, #510, #513, #516 and #517, and the Telegram channel as #508, #509,
#511, #512, #514 and #515). This is a minor release with three themes: the event's settings page is split into
sections and saves by itself, the photo book is rebuilt (three styles, a choice of photographs, the guest book, a printer
version), and guests can send photographs and videos from a Telegram group. Two migrations, 033 (`channels`) and 034
(`album_books_v2`), applied at start-up. Eight settings are new in `.env.example`, all optional. Telegram stays off
unless a bot token is set.

### Guests

- **Photographs and videos from a Telegram group** (#508, #509, #511, #512, #514, #515). When the host has connected a
  group, its members post photographs, short videos and pictures sent as files in the group, and they become
  photographs and clips of the event. The bot reacts with a 👍 on each message it takes. Text, stickers, polls and other
  bots are ignored and never stored. The group is connected with `/soiree CODE` (aliases `/event`, `/feier` and
  `/evento`); every command works in every group, in any of the five languages, with or without accents.
- **`/oublier` erases what the sender posted** (#511, #512), with its aliases in the four other languages;
  `/confidentialite` sends the address of the privacy notice. What is kept is a fingerprint of the Telegram account
  (different at every event), the first name and the initial of the last name, the group's title and a counter of media
  received: no number, no `@handle`, no message text. [docs/TELEGRAM.md](docs/TELEGRAM.md) is the guide.
- **The guest privacy notice says that a photo book may carry a guest's words** (#516, #517). On an event with a
  guestbook it gains a sentence ("The organiser may put your words, with your first name, in the evening’s photo book, which they may have printed."), and its revision changes, so each guest of such an event reads it once more
  before their next photograph or message. Events without a guestbook are unchanged. The notice also gains a clause about
  Telegram on the events that use it (#511).

### Hosts and moderators

- **The settings page is in sections and saves as the host changes it** (#505). Six sections, one open at a time:
  Guests, Guestbook, Disposable camera, Room screen, Appearance, Schedule and retention. A closed section is
  summed up in one line, and the address `…/settings#wall` opens one. There is no Save button: a change is sent after
  400 ms of stillness, a status line says "Saving…" then "Changes saved", and a refusal puts the
  control back and says why. The welcome message and the date fields are saved when the host leaves the field. Two
  choices ask for a confirmation because they change the room at once: "Publish automatically", and turning on the
  disposable camera on a live evening that already has photographs. An option that means nothing while another is off is
  hidden.
- **A "Telegram group" panel and a switch in the settings** (#514, #512). In Settings › "Messaging", "Receive photos from a Telegram group" is off for every event, new or existing. The switch is absent when the box has no bot and
  greyed ("Not included in your plan") when the client's plan does not include it; a host whose plan was withdrawn can
  still switch it off. The event page then shows the panel: add the bot to the group, send the command it shows (in the
  language of the screen) from the group, and the bot answers once, in the language of the evening, saying whether photos
  go through the host first. The owner can unlink the group ("Unlink"); a group can only be linked while the event is
  open, and one already linked to another live event is refused.
- **Media from a group follow the event's moderation, and the console says where they came from** (#514, #515). Each
  one carries a "via Telegram" badge in the moderation queue, on the phone's moderation card too.
- **The bot says when it cannot see the photographs** (#512, #514). If Telegram's privacy mode is on and the bot is not
  an administrator of the group, Telegram never delivers the photographs; the bot then asks to be named administrator
  (no particular right is needed), and the host's panel shows the same hint as a warning.
- **A photo book in three styles** (#506, #507, #510, #513, #516, #517). A "Photo book" panel on the event page: three
  style cards (Classique, Magazine, Souvenir; the form opens on the one the wall's ambiance suggests), every photograph
  or a selection of about 60, 120 or 200, first names, captions, the guest book when the event has written messages, a
  printer version, and the three downloads. It remembers the last book's choices. A book made on 3.14 reads as
  Classique, every photograph, no guest book, no printer version.
- **A printer version** (#510, #513). Two more PDFs, the interior and the cover, with bleed, for an online printer
  (`book-print.pdf` and `book-cover.pdf`). Past `BOOK_PRINT_MAX_BYTES` the printer version is dropped and the screen
  book is kept.
- **A book is retired when a guest-book message leaves** (#516): when a guest takes a message back or erases it, a book
  that printed it is retired, and only a book that printed it.

### Operators

- **Telegram needs a bot and a token** (#512, #508). Create a bot with BotFather (`/newbot`), put its token in `.env` as
  `TELEGRAM_BOT_TOKEN` (a credential: never in `compose.yaml`, never in a log) and restart. **With no token the box
  makes no outbound call for this**, there is no poller and no worker, and the host's panel says there is no bot. With
  it, the box opens one long-poll connection to `api.telegram.org` (`getUpdates`); there is no webhook and no new public
  route, so a reverse proxy changes nothing. A token Telegram refuses turns the function off with a warning and the server
  starts. One token is one instance: two boxes polling with the same token fight. See
  [docs/TELEGRAM.md](docs/TELEGRAM.md).
- **The bot's privacy setting applies to groups it joins afterwards** (#512). Disable privacy mode in BotFather
  (`/setprivacy`) or make the bot an administrator; for a group the bot is already in, remove it and add it again, and
  restart EventSlide, which reads the flag at start-up.
- **The command menu is registered at start-up in five languages** (#512): once Telegram has identified the bot,
  EventSlide registers it (`setMyCommands`) in English, French, German, Spanish and Italian. A failure is a warning in
  the log and never disables the channel.
- **A per-client ceiling for channels** (#509, #514). On a hosted box, the operator console has a checkbox per client;
  **every client that already exists starts with it off**. `NEW_CLIENT_CHANNELS_ALLOWED` (needs `SITE_ADMIN=on`; `true`,
  `false`, `1` or `0`) is the default a client created by the operator starts with, and **absent means not allowed**, the
  opposite of `NEW_CLIENT_CLIPS_ALLOWED`. An event with no client (a self-hosted box) is not concerned.
- **Photo books: three settings** (#513): `BOOK_PRINT_ENABLED`, `BOOK_PRINT_MAX_BYTES` and `BOOK_MAX_MESSAGES`.
  The request body of 3.14 (`layout`, `showAuthors`, `showCaptions`) still works during 3.15 and is read as the Classique
  style; `layout` is removed from the answer in 3.16 and is always `"one"` until then. A body that mixes old and new
  fields is `400 request.invalid`. See [docs/API.md](docs/API.md).
- **A box with an older version cannot be started on this data.** The migrator refuses a database newer than the
  binary, so going back to 3.14 is a backup restore (see [Going back](docs/UPGRADING.md#going-back)).

### Under the hood

- **The settings autosave queue is shared** (#505): the wall panel's queue moved to `lib/useSettingsAutosave` and is
  generalised, with the end-to-end journeys of the sectioned page.
- **The photo book's engine and renderer** (#506, #507, #510): the plan, selection, chapters, page templates and
  three styles are domain code with generated-album tests; the renderer draws the plan and the worker builds from it.
  `fontkit` is now a direct dependency, and the three styles ship their own font faces with their licences.
- **The messaging channel is a port** (#508, #509, #511): the domain and use cases know no Telegram; the adapter, the
  poller and the worker are in `src/infrastructure` and `src/main`. The design is [ADR 0015](docs/adr/0015-messaging-channels.md).
- **A Telegram group through the real server** (#515): an end-to-end journey drives it against a fake Bot API, including
  unlinking and `/oublier`.

### Dependencies and security

- **Open Dependabot pull requests #501 to #504 are not in this release.**
- **The bot token is a credential** (#512, #508): it sits in every Telegram URL, so the box never logs it, and
  [docs/SECURITY.md](docs/SECURITY.md) §28 has the security argument. A suspended client cannot unlink a group.

### Behaviour changes to check before upgrading

- **Two migrations, 033 and 034, applied at start-up** and only going forward. 033 (`channels`) adds three tables
  (`channel_bindings`, `channel_media_jobs`, `channel_cursors`) and three columns with defaults (`guests.channel`,
  `guests.channel_sender_key`, `clients.channels_allowed`). 034 (`album_books_v2`) rebuilds `album_books` to hold the new
  options, the plan and the printer version's size; a book made on 3.14 is kept as it is. Nothing else is rewritten. Back
  up first, and note that going back to 3.14 is a backup restore.
- **Eight new optional settings** in `.env.example`: `TELEGRAM_BOT_TOKEN` (unset: Telegram off),
  `TELEGRAM_API_BASE_URL` (`https://api.telegram.org`), `TELEGRAM_MAX_FILE_BYTES` (20 000 000),
  `MAX_QUEUED_CHANNEL_MEDIA_PER_EVENT` (200), `NEW_CLIENT_CHANNELS_ALLOWED` (absent: not allowed; needs `SITE_ADMIN=on`),
  `BOOK_PRINT_ENABLED` (`true`), `BOOK_PRINT_MAX_BYTES` (734 003 200) and `BOOK_MAX_MESSAGES` (60). Nothing is required.
- **Telegram is off everywhere**: `allowTelegram` reads off for every event, new or existing, and every client that
  already exists has channels off. With no `TELEGRAM_BOT_TOKEN` the box makes no outbound call for it.
- **The guest notice's revision changes on an event with a guestbook** (`guestbookBook=print`): each guest reads it once
  more before their next photograph or message. An event that connects a Telegram group gains one more clause.
- **The request body of the photo book's `POST` of 3.14 still works**, and `layout` leaves the answer in 3.16.

## [3.14.0] - 2026-11-18

Everything merged to `main` after the tag `v3.13.0`: pull requests #466 to #496, #498 and #499 (33 pull requests; the
disposable camera came in as #477, #479, #480, #482, #483 and #484 through the branch `feat/appareil-jetable`, then #498
and #499). This is a minor release with five features: scheduled announcements on the wall, a verified album archive
with a deletion date and warning e-mails before the purge, a "Save to my phone" button for guests on the photo feed, voice
messages in the guestbook, and the disposable camera ("Disposable camera"), where the photographs stay hidden until a
reveal. Four migrations, 029 (`event_announcements`), 030 (`event_purge_notices`), 031 (`event_exports` and
`event_export_requests`) and 032 (`guestbook_voices`), applied at start-up; the disposable camera adds none. Eight
settings are new in `.env.example`, all optional.

### The room

- **A scheduled announcement on the wall** (#471, #472, #473, #474). The host writes a sentence and an hour, for
  example "Cake at 10 pm". A full-screen announcement shows a countdown band at the top of the wall, then a full-screen
  card at the hour, for 10 to 120 seconds; a discreet one is a small pill over the photos ("encore n min", then
  "under 1 min left") for 5 to 30 minutes while the slideshow goes on. The band gives way to the photo challenge's banner,
  and the pill never takes the place of the guestbook or the slideshow. A wall with no announcement shows what it showed
  before.
- **Voice messages make no sound in the room** (#491, #492, #496): they are listened to in the console only, never
  played or shown on the wall, and the wall does not re-read for them. The wall and the console also tell the browser
  that the microphone is not theirs (`Permissions-Policy: microphone=()`).

- **The disposable camera: a waiting wall, then the reveal** (#480, #477). On an evening where a host has turned
  "Disposable camera" on, the wall shows no photograph before the reveal. It says the hour ("Reveal at 22:00"),
  or "The photos will be developed at the reveal" when the host reveals with the button, and how many photographs are
  "being developed". At the hour, or when the host presses "Reveal now", the wall switches to the
  slideshow, each screen a moment apart so that a room of projectors does not flash together. A wall of an event
  without the mode is unchanged.
- **A film look on the screens** (#483). With "Film look" on, the wall, the feed and the gallery show the
  photographs with a sepia, slightly contrasted look. It is a filter on the display only: originals, the ZIPs and every
  download are exactly what the guests sent, and the shared gallery says so. On a projector that cannot afford it, the
  wall gives up the slow zoom first; the look itself stays.

### Guests

- **A "Save to my phone" button under the photos of the others, on the feed** (#485, #486, #487, #488). One tap puts the photo on
  the phone: on an iPhone through the share sheet to Photos, elsewhere as a download. The host can switch it off. A
  photo that was taken down is not saveable, and the route answers the same way for a photo that does not exist and one
  that is not the guest's to take. The privacy notice gains a sentence, only where the switch is on.
- **A voice message in the guestbook** (#489, #490, #491, #492, #493, #494, #496). Under "Leave a note", a guest
  records up to 60 seconds in the browser, listens to it, adds a caption and sends it. It is stored as AAC mono, goes
  through the same moderation as a written message, is queued on the phone and sent again on a bad network, and
  appears in "My messages" ("Processing", "Try again"). A guest who takes it back or erases it loses the
  recording itself, not only the row. A browser with no microphone, or a box served over plain `http://`, sees no
  button and the guestbook is as it was. The privacy notice says what a voice message is before the guest records.
- **A disposable camera: a limited roll, and nothing on screen before the reveal** (#482, #477, #484). A guest sees
  "n shots left" (a pose is a photograph sent; 27 in the template, the host may choose another number or none),
  "Fresh roll: n shots" at the start and "Roll finished: your camera is empty" at the end. Their own
  photographs wait in black and white, "Will be developed at the reveal", and the feed of the others says when the
  photographs will be revealed and shows nothing, not even a count of someone else's. The line under the title says
  "Take your photos: they will be developed at the reveal" (with the hour when there is one). At the reveal the
  photographs appear and the guest is told "Your photo has just been developed". **Nothing can be saved from the feed
  before the reveal, the author included** (#498): the guest-save route answers `404 photo.notFound` to everybody until
  then. The privacy notice says it plainly (photographs held until the reveal, the number of poses, the film look).
- **Captions, names and challenge prompts no longer cut a composed emoji** (#470): lengths are counted in characters,
  as the server counts them, instead of letting the browser cut a flag or a family emoji in two.

### Hosts and moderators

- **Announcements from the event page and from the wall's drawer** (#474, #471). A panel on the event page and a
  section in the drawer: text, kind (full screen or discreet), hour (read in the browser's time zone, with a warning
  for an hour more than twelve hours away and a minute of grace), countdown and duration, then correct, launch now or
  delete. A moderator can do it from a phone. The server holds the rules (no overlap, no edit once it is on the wall).
- **The album's deletion date, and an archive to take before it** (#475, #476, #478). The event page shows a band
  with the date, counted on the server's clock. The host asks for a **verified archive**: a ZIP of the album with a
  `MANIFEST.sha256` of every file's SHA-256 digest, which the box reads back in full before it offers it. The page shows
  its states (working, ready, incomplete, retired, changed, no room, failed, sent). An archive is retired when a photo,
  a guest's contribution or a take-down changes the album, and it goes at the first of seven days, 48 hours after it
  was sent in full, and the album's deletion date. Deleting an album early now asks for a word when no complete archive
  was sent in full, and says what would be lost.
- **Owners are written to before an album is deleted** (#475): 14, 3 and 1 day before the purge, once per threshold,
  **if `SMTP_URL` is set**; nothing is sent otherwise.
- **A client being offboarded can export its albums** (#475). During the grace period it was refused with
  `403 client.suspended`.
- **The host's `album.zip` gains a last file, `MANIFEST.sha256`** (#475), and a clip that is corrupt on disk now aborts
  the download instead of being delivered.
- **A guest-save switch on the settings page** (#485). On for a new event, off for the "Conference" template and for
  every event that already exists. The statistics page counts the photos guests saved from the feed (#488).
- **Voice messages: settings, console and moderation** (#492, #495, #493). A "Voice messages" section in the event's
  settings (on or off, **sealed** until an hour chosen or the end of the evening), flagged when the address is not
  https. The "Wedding" template turns it on; **every existing event has it off**. The messages tab of the console plays
  a message, publishes or refuses it like a written one, offers "Keep the N waiting messages" (with a
  confirmation) and, to the owner while the box is sealed, "Open now". The archive carries the recordings,
  and the deletion band counts the voice messages the purge would lose.
- **The disposable camera, from the settings, the console and the template** (#479, #477, #484). A section
  "Disposable camera" in the event's settings: on or off, "Reveal at a set time" (or no hour, and the host
  reveals with the button), "Shots per guest" and "Film look". The "Disposable camera" template turns it on,
  with no hour, 27 poses, the film look, and **voice messages on and kept secret**. The event page and the console
  carry a banner ("Reveal in 1 h 20 min", "Reveal at the press of a button", how many photographs wait) and a "Reveal now" button, with a confirmation; once revealed, the hour can no longer be moved. The host and the moderators
  see every photograph as it arrives and can remove one before anybody else has seen it. A host who closes the evening
  before a revelation is warned that the photographs would stay hidden.
- **On a reveal evening, the secret voice messages open at the reveal** (#499). If the mode is on and the voice
  messages are kept secret, they open at the reveal or at the end of the evening, whichever comes first, and
  "Open now" disappears once it has happened. The checkbox then reads "Keep voice messages secret until the reveal", and the console says "Kept secret until the evening is revealed".
- **A refused export link says why** (#470): `album.zip` and `best-of.zip` ask first, and a limit (`429`) or a box not
  ready (`503`) becomes a message in the host's language instead of a blank page. The browser's Back button is held on
  the share link as it already was on the recovery codes.

### Operators

- **`npm run export`** (#481) writes the verified archive and its `MANIFEST.sha256` of each album about to go
  (`--due-within N`) or of one event (`--event`) to a folder **outside** the box (`--to`), by hand or from a nightly
  cron: closed events only, a read-only database, `--dry-run` writes nothing. Each run is staged in `<folder>.partial`
  and verified before it replaces the previous copy, so a failing night never deletes the last good one. The dry run of
  `npm run purge` gains an `archive=` column, and its log says which archive each album had (#475, #481).
- **Archives live on the box's disk** (#476): `<MEDIA_ROOT>/.exports/`, outside the event folders and the backups.
  Budget `EXPORT_MAX_TOTAL_BYTES` for it on top of the albums; a box with no room refuses (`409 export.noRoom`) rather
  than fill the disk. An off-box backup that copies hidden folders should skip it.
- **A voice message needs `ffmpeg`, https and a microphone** (#489, #490, #492). The same `ffmpeg` as the clips makes
  the AAC file; a box without it offers no voice message and its `/api/ready` is unchanged. A reverse proxy that sets
  `Permissions-Policy` itself must not overwrite `microphone=(self)` on the guest's pages with a blanket
  `microphone=()`. The disk a voice message takes is counted in the event's quota, in the backups and in the orphan
  sweep.
- **`npm run purge --dry-run` no longer fails on a database it opens read-only, and `seedDemo` refuses before it touches
  anything** (#468): a refused seed no longer empties the upload folders or creates the first owner. The texts of
  `purge` now say what it does: the row goes first and the bytes second, and a purge cut half way is finished by the
  media reconciliation the next time `npm run purge` runs, even with nothing due.
- **New bounds** (#486, #476): the guest-save route answers `429` past 40 a minute per guest and `503` with
  `Retry-After` past its concurrency or the box's ceiling; archives are limited to three a day per event.
- **The disposable camera on the server** (#477, #498). `POST /api/events/:slug/reveal` reveals the evening; `PATCH
/settings` takes an optional `reveal` group; `GET /wall`, the guest's feed and the shared gallery carry a `reveal`
  block. Before the reveal the wall serves no photograph, no identifier and no address, and the bytes of somebody
  else's photograph are refused. See [docs/API.md](docs/API.md).

### Under the hood

- **Server-sent events and signatures** (#469): the replay log and the open connections of the live stream belong to
  one `StreamHub` per server instead of the module, and the gallery's and the trusted device's HMACs use one
  `StatementSigner`. Cookies, keys and bytes are unchanged.
- **Tests and docs** (#483, #484, #496, #466): a measurement of the film look's cost on the wall
  (`tests/e2e/perf/film-look.spec.ts`), the retouches that followed the 17 November demonstration (the guest's and the
  waiting wall's phrases, the notice, the console banner), and the voice guestbook's end-to-end journeys (offline recording, one entry on
  reconnect, a 375 px phone, the wall hearing nothing); the release recipe holds the Discussion command used for 3.13.0.
- **The test hook `e2e_phase_ms` is bounded** (#470): 100 to 600 000 ms; anything else is ignored.

### Dependencies and security

- **`ci.yml` pins its actions by commit and declares read-only permissions** (#467), as `release.yml` already did. No
  product change.

### Behaviour changes to check before upgrading

- **Four migrations, 029 to 032, applied at start-up** and only going forward: `event_announcements` (029),
  `event_purge_notices` (030), `event_exports` and `event_export_requests` (031), `guestbook_voices` (032). Nothing
  existing is rewritten. Back up first.
- **Eight new optional settings** in `.env.example`: `GUESTBOOK_VOICE_ENABLED` (`true`), `MAX_VOICE_SECONDS` (60, 10 to
  180), `MAX_VOICE_BYTES` (4 000 000), `EXPORT_ENABLED` (`true`), `EXPORT_TTL_DAYS` (7, 1 to 90), `EXPORT_MAX_BYTES`
  (10 GB), `EXPORT_MAX_TOTAL_BYTES` (12 GB) and `EXPORT_MAX_PER_EVENT_PER_DAY` (3). Nothing is required.
- **Disk**: a verified archive is a copy of the album kept for up to seven days on the same disk. Budget for it.
- **Off on every existing event**: voice messages (`guestbookVoice.enabled`), guest saving (`allowGuestSave`) and the
  disposable camera (`reveal.enabled`) read off for an event created before this version, so the upgrade changes neither
  what a running event does nor the notice its guests have read. A new event has saving on (not from the "Conference" template) and voice on only from
  "Wedding". Switching any of them on makes each guest read the privacy notice once more before the next send.
- **No migration beyond 032 for the disposable camera**: the mode lives in the event's settings, read as off when the key is
  absent, and nothing is set in `.env`. A web page left open across the upgrade does not know the new `reveal` blocks:
  reload the screens, or upgrade before an evening where the mode is on.
- **The notice's revision changes only on events that use the new features**: the disposable camera adds three clauses
  (photographs held until the reveal, the number of poses, the film look), the guest save and the voice messages one
  each; an event that uses none of them keeps its revision and its guests' acknowledgements. Moving the reveal hour, or
  revealing now, asks nobody to read it again.
- **With `SMTP_URL`, owners start receiving purge warnings** 14, 3 and 1 day before an album is deleted.
- **`Permissions-Policy` now says `microphone=(self)` on the guest's pages**, `microphone=()` elsewhere.
- **`album.zip` has one more file**, `MANIFEST.sha256`, and aborts on a corrupt clip.

## [3.13.0] - 2026-11-13

Everything merged to `main` after the tag `v3.12.0`: pull requests #444 to #447 and #449 to #463. This is a minor
release: the host's event page opens with a guided tour on the first visit, and a code review of the whole
application (security first) was turned into fixes: the consoles and the wall no longer keep a stale answer under
load, a guest's waiting photos survive more of what a phone does to them, and four doors that had no bound now have
one. One migration, 028 (`user_tours`), applied at start-up. Nothing to set.

### The room

- **Under steady traffic the wall keeps reading its playlist** (#454). Each signal used to cancel the read in
  flight and start another, so with photos arriving faster than a read completes none ever landed and the wall
  stayed on its last answer. One read is in flight at a time, signals that arrive meanwhile ask for one more after
  it, and a burst is grouped over 250 ms. After the stream reconnects the wall reads again, at a slightly random
  delay so a room of screens does not ask at the same instant.
- **A photograph that fails to load never shows the browser's broken-image mark** (#460): it is hidden, its place
  kept, and the wall reads its playlist again, once. The arrival tone is asked for again at the next chime after a
  failed load, instead of staying silent for the evening.

### Guests

- **Photos waiting to be sent survive more** (#453, #459). On a phone whose browser has no storage for the queue
  (private browsing), photos still waiting are kept when the guest leaves the upload screen and sent when they come
  back to it; a page reload still loses them. The `?offline=off` switch still turns the offline mode off, and now
  sends the photos the queue was holding instead of deleting them.
- **Composed emojis stay whole in a caption, a name or a message, and lengths are counted in characters** (#461),
  as the guestbook already did: a family emoji or a flag is no longer cut in pieces, and no longer costs several
  characters of the limit.
- **A slow-motion clip comes out at 60 frames per second** (#458) instead of its declared 120 or 240, which no
  projector shows and which cost the box minutes of encoding. A file declaring more than 1 000 frames per second
  is refused as corrupt.

### Hosts and moderators

- **A guided tour on the first visit to an event's page** (#450): welcome, the "Now" card, the access card,
  the lifecycle button, "Moderate" and "Open the screen", "The whole event", and the "Guided tour" button that
  replays it at any time. Offered once per account, remembered on the server, so not again after a reload or on
  another device; not offered by itself on a live event with photos waiting. A moderator gets a shorter one. In the
  five languages.
- **A decision key held down decides one photo, not the whole queue** (#462): the keyboard's auto-repeat of P, R,
  H, F, Z and Space is ignored in both consoles; J and K still repeat to move.
- **The moderation consoles read again when the live stream comes back** (#454, #462), photos and guestbook, so the
  "Live" badge no longer sits on a queue from before the cut. A guestbook decision that fails goes back to its
  place with the count corrected, and an undo whose second half fails keeps what the first half restored.
- **A save is no longer overwritten by an older answer** (#460, #462): the wall panel numbers its saves and keeps
  the newest, and a page that reloads while a save returns keeps the saved values.
- **The browser's Back button asks before leaving the recovery codes** (#462), like the links of the page already
  did, and the moderator invitation link asks until it has been copied. A long press on Back that jumps several
  pages at once is not held.
- **The shared gallery's viewer stays on the photograph being looked at** (#460) when the album changes under it,
  (it closes if that photograph is gone), and reads the album again when the phone wakes up, so its one-hour
  addresses are fresh.
- **Changing or resetting a password can no longer undo what happened meanwhile** (#452). The password is written
  only if the account is still enabled and its password is still the one that was checked, so an owner who disables
  an account, or a reset, is not silently reversed by a change that was in flight.
- **The current password is no longer guessable without limit on the change-password form** (#455): it has the
  limits of a sign-in's second step and shares the account's budget of ten wrong attempts per quarter of an hour.
  Only a wrong current password spends it; a new password the policy refuses spends nothing.
- **At most two ZIP exports at once per account, four on the box** (#457), the album and the best-of counted
  together; past that the answer is `429 rate.limited` or `503 service.notReady` with `Retry-After: 30`.
- **A new account's address must be one mailbox** (#461): a list of addresses, or a name with an address in angle
  brackets, is refused. Addresses already stored are read as before, and their accounts sign in as before.
- **The moderation queue asks storage for the page it shows** (#461) instead of loading the whole event and
  sorting it in memory, and a guest can no longer write a caption on an event that has stopped accepting (they
  can still remove theirs).

### Operators

- **A request must arrive within the upload time plus one minute** (#451). The server had no limit on how long a
  request takes to arrive, so a connection that sent a JSON body one byte at a time was held for ever, without
  signing in. The limit is `UPLOAD_BODY_TIMEOUT_SECONDS` + 60 s (never under 70 s) and bounds reception only: an
  SSE stream and a ZIP export are not cut by it.
- **`backup` and `restore` refuse an archive that overlaps the installation** (#456): an archive inside the media
  root, the media root inside the archive, or the database inside the archive. `restore --force` used to empty the
  media root and delete the archive it was reading from, after the database was already replaced. The refusal
  names both paths, says what to do, and touches nothing. The image's default layout (`/data/media` beside
  `/data/backups`) is not concerned.
- **A stored photograph is on the disk before its row exists** (#458): the media file is synced before it takes its
  name and its directory after, so a power cut no longer leaves a row over an empty file. The clip encoders are
  recognised by their whole name: a build that only has `libfdk_aac` no longer passes for one that has `aac`.
- **The wall's `e2e_interval` and `e2e_transition` address parameters are bounded** (#460) to what the settings
  accept (0, or 50 ms to 10 minutes; 0 to 10 s): a link can no longer put a projector in a one-millisecond loop.

### Under the hood

- The host surface signs in through the API in the end-to-end fixture (#449). A release recipe for agents,
  `.claude/skills/eventslide-release/` (#463). No product change in either.

### Dependencies and security

- nodemailer 10.3.1 to 10.4.0 (#444); two GitHub Actions (#445); development dependencies, among them jsdom 31
  (#446, #447).
- The findings above come from one review on 13 November; none was known to be exploited. The ones with a
  security bearing are #451 (unbounded request reception), #452 (a disabled account re-enabled by a concurrent
  password change), #455 (unlimited guesses of the current password) and #457 (unbounded exports).

### Behaviour changes to check before upgrading

- **One migration, 028** (`user_tours`), applied at start-up: a new table, nothing existing is rewritten. Back up
  first, as for every upgrade.
- Nothing to set in `.env`. `UPLOAD_BODY_TIMEOUT_SECONDS` now also decides the server's request timeout (its value
  plus 60 s), which bounds how long any request takes to arrive. A reverse proxy's own body timeout stays as
  `.env.example` already says: at least `UPLOAD_BODY_TIMEOUT_SECONDS`.
- `POST /api/auth/password` can now answer `429`; the host ZIP exports can answer `429` or `503` with
  `Retry-After`. A script that calls them should wait and try again.
- A `backup --to` or a `restore` whose archive sits inside `MEDIA_ROOT` (or the reverse) is now refused. Move the
  archive beside the media root.
- Clips declared above 60 frames per second are stored at 60.
- Every account sees the guided tour once, on its next visit to an event's page.

## [3.12.0] - 2026-11-12

Everything merged to `main` after the tag `v3.11.0`: pull requests #438, #440, #441 and #442. This is a minor
release: the wall gives the join QR a place of its own in each layout, the moderation queue has one address that
opens the phone's screen or the laptop's by itself, and the host's event page leads with what the moment asks for.
No migration, nothing to set.

### The room

- **The join QR has a place of its own in each wall layout** (#440), instead of one card in a corner that hid half
  a mosaic tile, cut filmstrip frames and pushed the split off centre: a cartel on the spotlight's caption line, the
  mosaic's last tile ("Your photo here"), the collage's last column, a fourth polaroid print, a tag at the end of the
  clothesline, a ticket under the filmstrip, a medallion between the split's two panes. The QR itself is the same
  everywhere. The host's choice of corner (spec 14) now applies to the spotlight only, and the wall panel says so.
  On a screen with a pointer, the invitation's close button shows only under the pointer or the keyboard.

### Hosts and moderators

- **One address for the moderation queue** (#441). `/admin/events/:slug/moderation` opens the phone's screen on a
  phone (narrow, or a finger on a screen under 1024 px) and the laptop's console elsewhere. Each screen has a button
  to the other one, for a wrong guess, and that choice is remembered on the device. The event page has a single
  "Moderate" tile; the "Moderation on a phone" tile is gone. The old `/admin/events/:slug/moderation/mobile`
  address still works: it opens the phone's screen and remembers it. Signing in or accepting an invitation as the
  moderator of one event lands on the one address.
- **The event page leads with what the moment asks for** (#442). A "Now" card changes with the status:
  before the evening, the steps to get ready and "Open to guests"; during it, the queue (with what waits there)
  and the screen, with "End the event" always at the card's foot beside the automatic times; after it, the
  album to download and to share. Beside it, a compact access card: the code, the link with "Copy the link",
  printing, and "Show the QR code full size" for a guest at the laptop. Below, "The whole event" lists every
  other destination as a tile. The printed page is unchanged: the access card alone, with a large QR.

### Under the hood

- **The operator is held to a signed-in stranger's answer on every route outside `/api/site`** (#438), body
  included, by contract tests. No product code changed.

### Behaviour changes to check before upgrading

- No migration (the last is still 027), nothing to set in `.env`.
- Bookmarks and home-screen shortcuts to `/admin/events/:slug/moderation/mobile` keep working; they now redirect
  to `/admin/events/:slug/moderation`.

## [3.11.0] - 2026-11-08

Everything merged to `main` after the tag `v3.10.0`: pull requests #434, #435 and #436. This is a minor release:
a photo awaiting the host reads as "waiting" instead of as a display bug, a bug fix so that each photo is filed
under the mission picked for it, and a video clip that can be filed under a mission like a photo. One migration
(027), applied at start-up, and nothing to set.

### Guests

- **A photo awaiting the host's approval shows in black and white, slightly faded** (#434), instead of the colour
  negative that guests took for a display bug. It takes its colours when the host publishes it. ADR 0010 is
  amended.
- **Each photo is filed under the mission selected when it was picked** (#435). A guest who picked several photos
  one after the other, then sent them in one go, had all of them filed under the last mission selected; each one
  now keeps its own. "Your uploads" labels every photo with its mission ("Mission: …"), or "Challenge" when it answers
  a challenge. `GET /api/events/:slug/photos/mine` returns `missionPrompt` and `answeredChallenge` on each item
  (see `docs/API.md`).
- **A video clip can be filed under a mission, like a photo** (#436). It counts toward the mission's progress on
  the wall once published, and shows the same label in "Your uploads". The mission is the one selected when the clip
  was picked.

### Hosts

- **A tagged clip counts for the mission on the wall** (#436), like a photo: the progress of a mission includes
  the clips filed under it. A mission deleted while a clip is still being prepared leaves the clip untagged.

### Operators

- **`POST /api/events/:slug/clips` takes an optional `missionId`** (#436), a uuid checked against the event. A
  mission that is unknown, deleted or another event's stores the clip untagged (a warning in the log, never a
  refusal); a malformed uuid is `400 request.invalid`. A client that sends none behaves as before.

### Behaviour changes to check before upgrading

- **One migration (027, `clip_mission`)**, applied automatically at start-up: a nullable `clip_jobs.mission_id`
  column and a partial index. It is `NULL` for every existing job and nothing is rewritten. Back up first, as for
  any upgrade: migrations only go forward.
- Nothing to set in `.env`. A phone left open across the upgrade keeps sending clips untagged until it is
  reloaded.

## [3.10.0] - 2026-11-08

Everything merged to `main` after the tag `v3.9.0`: pull requests #408 (the integration train of the 2026-11-07
reliability review: #393 to #407, #409, #410 and #421), #411 to #419, #422, #428, #430 and #431. This is a minor
release: a reliability review that fixed some fifteen real bugs (a guest's name, photo and challenge, the
moderation console, the operator scripts, Safari and iPhone), then a CI that stops failing at random. No
migration (the last is still 026), four new optional environment variables with the defaults the code already
had, and two behaviour changes to read below (and nothing to migrate or set).

### Guests

- **A photo is no longer lost to the server's full disk or to a quota a host can raise** (#399, #417). When the
  server ran out of disk or memory while re-encoding, the upload was refused as an invalid file and the phone
  deleted the photo from its outbox. The refusal is now a server fault with its own code,
  `image.renderUnavailable` (in the five languages), and the photo stays queued. A per-file refusal for
  `event.quotaExceeded` or `client.storageFull` also keeps the photo in the outbox, up to 12 hours or the maximum
  number of attempts, since a host can raise a quota; it used to be deleted.
- **Safari and iPhone: no more spurious "this page has expired"** (#421, #422). The service worker fetched the
  app's own files without the cookie and the server issued a new security token for each of them; under WebKit
  `document.cookie` then stayed stale and two uploads in a row were refused with `request.csrfMismatch`. Static
  files no longer create a token (server), and the client reads the current one (client).
- **The aurora background no longer starves Safari's frames** (#421). Its three full-screen `oklch` gradients
  dropped WebKit to two or three frames a second, enough to swallow taps and navigation; it is now a `color-mix`
  in sRGB, the same colour, back to about 37 frames a second.
- **A name typed while a scanned code resolves is no longer lost** (#401). The name field is not offered during
  the automatic join, and a name submitted while it is in flight is sent once it ends.
- **A "new version" reload no longer replaces a page the guest is leaving** (#401, #414), neither when leaving the
  page nor on an in-app navigation.
- **A request that goes quiet ends instead of hanging** (#403). A request fails after 30 seconds without an
  answer (an upload after 60 seconds without progress, then 180 seconds for the answer), so a photo stuck on a bad
  network is retried from the outbox instead of staying "sending" for ever. A live stream that a browser retry
  never reconnects is replaced after 90 seconds.
- **The offline page is served only to page loads** (#403): a script or stylesheet that was not cached now fails
  as it should instead of receiving HTML.
- **A challenge that is already over no longer shows its checkbox, and the countdown restarts with a new
  challenge** (#405).
- **The shared album no longer shows an old album under a new link** (#401).

### Hosts

- **Moderation and console actions no longer hang, overlap or fail silently** (#402). The moderation list drops
  its spinner when a quiet refresh fails; the "busy" state and a row's "pending" mark last until the last of
  several decisions has answered; a highlight (best-of star) is not undone by a stale read and a double press
  sends one request; the event settings draft picks up a welcome message changed on the server.
- **The `j` and `p` shortcuts work right after a message appears** (#421), in the guestbook console and in
  moderation: a key pressed just after a new render used the previous render's handlers and did nothing.
- **Copying a link or recovery codes says so when it fails** (#402): the host is told to copy by hand, in the
  five languages.
- **Logo and venue photo uploads are not cut on a slow Wi-Fi** (#417). The 30-second deadline of #403 would have
  aborted them; a multipart upload now has a 10-minute ceiling, and JSON requests keep their 30 seconds.
- **A refused range of the album book is an error, not a PDF** (#397): a JSON error with `Content-Range`; a
  missing media file no longer carries the one-year cache header.

### Operators

- **Four per-account hourly limits can be set** (#412): `INVITATION_RATE_LIMIT_PER_HOUR` (30),
  `VENUE_PHOTO_RATE_LIMIT_PER_HOUR` (10), `BOOK_REQUEST_RATE_LIMIT_PER_HOUR` (20) and
  `LOGO_RATE_LIMIT_PER_HOUR` (10), each between 1 and 1000. The defaults are the numbers that were fixed in the
  code. See [docs/OPERATING.md](docs/OPERATING.md).
- **`npm run purge` does the whole sweep** (#398): it also finalises the offboarded clients, prunes the audit log
  and deletes the event's album book PDF, as the retention timer does. A step that fails exits 1.
- **`purge --dry-run` and `migrate --status` create nothing** (#398, #412): the database is opened read-only, a
  path that does not exist is refused (exit 1) and a database with no ledger yet lists every migration as pending.
- **A live backup survives a media file that disappears** (#399): the file is listed as skipped and the archive
  is kept. A transcode started after shutdown no longer spawns a process, and a disk-space check with no path is
  "unreadable", not "sufficient" (#399, #400).

### Behaviour changes to check before upgrading

- **No migration** (the last is still 026), and nothing to set: the four new variables above default to the
  former fixed values.
- **A photo refused for `event.quotaExceeded` or `client.storageFull` stays in the guest's outbox** (#417) up to
  12 hours or the maximum number of attempts, instead of being deleted. A new error code,
  `image.renderUnavailable`, answers a disk or memory failure while rendering and also keeps the photo queued
  (API clients: see the error table of `docs/API.md`).
- **Multipart uploads of a logo or a venue photo have a 10-minute ceiling, JSON requests a 30-second deadline**
  (#403, #417). Other requests of the web client now fail after 30 seconds without an answer instead of waiting
  for ever.

### Dependencies and security

- **Dependency bumps** (#395): `vitest` and its coverage plugin 5.1, `vite` 8.3.6, `@vitejs/plugin-react` 6.2.1,
  Playwright 1.65 and `express-rate-limit` 8.7.3. `npm audit` reports nothing, and a plain `npm ci` works on
  Windows without Visual Studio. TypeScript 7, `@types/node` 26 and `jsdom` 31 are left out on purpose.

### Tests and CI

- **A fixed, reproducible and sharded end to end CI** (#396, #407, #413, #421, #428, #430, #431). Each project
  runs in shards, one runner each, behind an aggregate job that keeps the five required check names (#428); the
  frame-rate specs run alone in a `perf` project. The jobs run in the Playwright container, and
  `npm run test:e2e:docker` runs the same image from a workstation (#431); timing-driven wall specs move a frozen
  `page.clock` instead of waiting real seconds. A `@quarantine` tag keeps a known flaky test out of the gate in a
  non-blocking job, each shard prints a flake-rate table, and a pull request repeats its changed specs five times
  (#430). The `main` runs are no longer cancelled, and the last journeys that passed only on a retry are fixed.
- **Server and web tests are deterministic** (#393, #394, #412, #419): one shared listening server per app
  (a guard refuses a direct `supertest` import), shared `FakeEventSource` and `deferred()`, `sessionStorage`
  cleared between tests, the three giant suites split by behaviour, and coverage gates ratcheted up to the
  measured level (#416).
- **Structure, with no behaviour change** (#397, #399, #400, #404, #406, #409, #410, #414, #415, #418): each
  business rule written once, a feature of the web app may no longer import another and a route no other route,
  long use cases split into named steps, the composition root split by feature, unused port methods removed and
  every port under a contract test. The testing guide, recipes and `ARCHITECTURE.md` follow (#411).

## [3.9.0] - 2026-11-06

Everything merged to `main` after the tag `v3.8.1`: pull requests #375, #376, #377, #379, #381, #382, #383,
#384, #385, #386, #387, #388, #390 and #391. This is a minor release: the new brand logo on EventSlide's own screens, a
dependency fix for a Dependabot alert, and a CI that no longer lets a flaky test hide behind retries. No
migration (the last is still 026), no new environment variable, and nothing to change before upgrading.

### Guests

- **An upload refused as "this page has expired" is sent again once** (#391). After a reload, Safari could
  send the photo with a security token the server had already replaced; the server refused it before storing
  anything, and the guest lost the photo. The upload now repeats once on that refusal only, like every other
  request already did, never in a loop. Found by the end to end suite on webkit-mobile.

### Hosts

- **The brand logo on EventSlide's own screens** (#381, #382, #383). The icon of the browser tab, of the
  installed app and of the iOS home screen is the final "tirage suspendu" drawing (#381). The lockup (the mark
  and the wordmark) is on the sign-in pages (sign-in, second factor, forgot and reset password, invitation), the
  events list, About, the error page and the 404, and a garland hangs over the sign-in (#382); it only moves
  when the system does not ask for reduced motion. The mark alone, small, is in the host console header for a
  signed-in host or moderator, and links to the events list (#383). The guest pages and the wall are unchanged.
  No new text and no change to the install manifest.

### Behaviour changes to check before upgrading

- None: no migration (the last is still 026), no new environment variable, nothing to change before
  upgrading.

### Dependencies and security

- **`minimatch` 11.0.1 for the archiver's glob reader** (#379, Dependabot alert #44). `readdir-glob`, which
  `archiver` uses, now gets `minimatch` 11 through a scoped override. Not reachable from untrusted input: the
  product never calls `archiver`'s `glob()` or `directory()`, and no user input reaches a pattern. A development
  copy of `minimatch` 10 (ESLint) stays, and Dependabot may still list it.
- **Patch bumps of three runtime dependencies** (#376): `express-rate-limit` 8.7.2, `nodemailer` 10.3.1 and
  `react-router-dom` 7.18.5.
- **The `node:24-bookworm-slim` base image** moves to a newer digest (#375), in both stages of the `Dockerfile`.
- **Development tools** (#377): `eslint` 10.14.0, `fake-indexeddb` 6.2.7, `globals` 17.14.0 and
  `typescript-eslint` 8.72.1.

### Tests and CI

- **A test that passes only on a retry now fails the build** (#386). CI keeps its two retries, but a reporter
  lists every test whose outcome is "flaky" in the log and in the job summary and makes the job exit non-zero.
  Local runs are unchanged.
- **The end to end fixtures no longer trip the event creation limit** (#385): the stock test server raises
  `EVENT_CREATION_RATE_LIMIT_PER_HOUR` to its ceiling, so a worker that seeds many events no longer fails its own
  setup with a 429. The product default is unchanged.
- **Three end to end specs no longer flaky** (#388): forgot-password waits for the page before typing,
  photo-book asserts the event name the server returned, and the print-kit QR checks no longer depend on
  anti-aliasing.
- **Two unit tests no longer race their renders** (#384, #387): `HostBreadcrumb` waits for its own crumb before
  counting links, and `LoginPage` waits for the password field before reading it. Test files only, no assertion
  weakened.

## [3.8.1] - 2026-11-05

Everything merged to `main` after the tag `v3.8.0`: pull requests #372, #373 and #374. This is a patch
release: two fixes and one polish. No migration, no new environment variable, no dependency change, and nothing
to change before upgrading.

### Fixes

- **The wall's cursor stays visible while the owner uses the settings drawer** (#372). Moves over the drawer
  were swallowed, so the cursor, the bar and the sound icon hid while the mouse was moving. The anonymous wall
  is unchanged.
- **The guest upload pane folds only from its chevron** (#373). The fold after a scroll gesture upwards, added
  in 3.8.0, is removed; the "Fold" button still folds the pane and the selection is still kept.

### Guests

- **The trim screen has a play/pause button and shows the frame under the handle** (#374). The text button
  becomes a play/pause icon whose name follows its state, and dragging a handle pauses the preview and shows
  the video frame at that position.

### Behaviour changes to check before upgrading

- None: no migration, no new environment variable, nothing to change before upgrading.

## [3.8.0] - 2026-11-04

Everything merged to `main` after the tag `v3.7.0`: pull requests #360, #361, #362, #363, #364, #365, #366,
#367, #368 and #369. This is a minor release, the third batch of the 3 November specs: a photo challenge that
has its own text and its own answers, a guest upload pane that folds into a bar, and four fixes on the wall. It
breaks nothing that [docs/UPGRADING.md](docs/UPGRADING.md#what-a-version-number-promises) promises to keep, but
it applies one migration (026) and makes every guest's phone read the challenge, so read "Behaviour changes to
check before upgrading" and [Upgrading to 3.8](docs/UPGRADING.md#upgrading-to-38) before you upgrade.

### Guests

- **"I’m taking part in the challenge"** (#363, #366). While a challenge runs and a photograph is chosen, a checkbox above
  "Send" says so, and it is checked by default (it is checked again for every batch), so a guest who does
  nothing special answers the challenge. Unchecked, the photograph is an ordinary one. The challenge band shows
  even when the host set no mission, and the "Take up the challenge" button is gone. A video does not answer a
  challenge: the box is not shown while a clip is in hand.
- **The upload pane folds** (#365). A "Fold" button on the queue summary line folds the pane into a bar of
  at most 14 % of the screen: a large "Send a photo", or, once photographs are chosen, their thumbnails,
  a count and "Envoyer N". The bar also keeps the offline notice; the "I’m taking part in the challenge" box stays in the pane, keeps its state through a fold, and a send from the bar takes part by default. A tap opens the pane
  again with the selection intact. The pane also folds by itself after a guest scroll gesture upwards (48 px
  net), never while sending or typing a caption, and never opens by scrolling.

### Hosts

- **A challenge has its own text** (#363, #364). The console's photo challenge card and the wall panel's
  challenge section have a text box (60 characters, one line, with a counter), six ready-made ideas per
  language, the event's last five challenge texts, and an optional "One of my missions" row that takes a
  mission's text. Launching stays disabled while the box is empty. A challenge no longer needs a mission, and
  the answers counted are the photographs that named the challenge, not those filed under its mission.
- **Deleting a mission no longer stops a running challenge** (#363): the challenge keeps its own frozen text.

### The wall

- **The arrow keys step through photographs and leave a guestbook card** (#360). A press used to count as a
  change of photograph, so it could summon cards and never left one. Cards now come every Nth automatic change
  only, and an arrow dismisses the card then moves the photograph underneath.
- **A running challenge stays above guestbook cards** (#362). The banner used to be covered by a card, and no
  new card appears while a challenge runs; a card already up ends normally and the rhythm resumes after.
- **The switches of the settings drawer read on and off at a glance** (#361). 44 by 24 track, a neutral track
  with a left knob when off, the ambiance's accent with a right knob when on, contrast of at least 3:1 checked
  in the seven ambiances.
- **The mixed wall changes phase at every boundary** (#369). The timer that ends a phase could fail to re-arm
  when two consecutive phases reported the same time left, leaving the wall on one phase until something else
  rendered.

### Behaviour changes to check before upgrading

- **One migration, applied at boot, 026.** `026_photo_challenge` adds a nullable `challenge_id` column to
  `photos` and a partial index; it is `NULL` for every existing photograph and nothing is rewritten (#363). It
  only goes forward; going back is the restore of the archive taken before the upgrade.
- **`POST /api/events/:slug/challenge` takes `prompt` and an optional `missionId`.** `prompt` is at most 60
  characters on one line; with neither a text nor a mission, the answer is `400`. The old body (a `missionId`
  alone) is still valid and the challenge takes the mission's text. `GET /api/events/:slug/challenge` gains
  `recent`, the five last distinct texts, for the host only.
- **The photo upload takes an optional `challengeId`.** The server keeps it only if it names the event's latest
  challenge and the upload was received between its start and a minute after its end; otherwise the photograph
  is stored plain, with no error.
- **The count of answers reads `challenge_id`.** A challenge running at the moment of the upgrade loses the
  answers sent before it (a challenge lasts 30 minutes at most), and a phone left open across the upgrade does
  not tag its photographs until it is reloaded.
- **Every guest's phone now reads `GET /api/events/:slug/missions/mine` every twenty seconds while the page is
  visible, on every event, with missions or not** (#366). Until now an event with no mission was spared it;
  watch the load at your first large event. No environment variable controls it.
- **Deleting a mission no longer stops a running challenge** (#363).
- **A video does not answer a challenge** (#366).
- **The guest upload pane can fold** (#365). Nothing to set.
- **No new environment variable.**

### Documentation, tests and dependencies

- `docs/API.md` describes `prompt`, the optional `missionId`, `recent`, the upload's `challengeId` and the
  challenge read on every event; `docs/UPGRADING.md` has the "Upgrading to 3.8" section.
- New guards: server mutations on the answer window and the count, a stacking test for the challenge banner, a
  geometry test for the switches, tests for the fold, an end to end journey for the guestbook cards on the wall
  (#367), and deterministic clocks for the wall's served-again and mixed-phase tests (#368, #369).
- No dependency changes.

## [3.7.0] - 2026-11-04

Everything merged to `main` after the tag `v3.6.0`: pull requests #343, #345, #346, #347, #348, #349, #350,
#351, #352, #353, #354, #355, #356 and #357. This is a minor release, the second batch of the 3 November
specs: guestbook messages in the moderation console, the cut of a video that is too long on the guest's phone,
a settings drawer and an icon bar on the wall, and two fixes to how a photograph fills the screen. It breaks
nothing that [docs/UPGRADING.md](docs/UPGRADING.md#what-a-version-number-promises) promises to keep, but it
applies one migration (025), adds one runtime dependency and redraws the mosaic layout, so read "Behaviour
changes to check before upgrading" and [Upgrading to 3.7](docs/UPGRADING.md#upgrading-to-37) before you
upgrade.

### Guests

- **A video that is too long is trimmed instead of refused** (#347, #349, #354). A recording longer than the
  limit opens a trim screen: two sliders (keyboard and screen readers come with them), a muted looping preview,
  a line that sums up the extract, and a default selection that is already valid, so one tap sends. The handles
  cannot produce an invalid range (one second at least, the limit at most). When the guest sends, the phone
  cuts the extract out of the MP4 or MOV file without re-encoding it and uploads only that; the extract starts
  on the keyframe before the chosen start (about a second earlier). A recording too heavy for the limit but
  trimmable is no longer refused. If the cut cannot be made, the whole file goes up with the range when it
  fits, and is refused as too large when it does not.

### The wall

- **A portrait photo shown full screen is never cropped** (#356). The large photograph (the spotlight, the
  alternating wall's photograph phase and the new-photo presentation) now fits the screen on both axes,
  letterboxed on the blurred ground, instead of filling the width and losing the top and the bottom. A tall
  photo gets its own slow zoom, from slightly smaller to exactly the whole photo.
- **The mosaic shows most of every photo** (#357). Six equal cells of about 5:4 replace the 4x3 grid with its
  flat cells and its 2x2 hero tile. A photo is cropped to its cell only when at least 70 % of it stays
  visible; otherwise it is shown whole over its own blurred thumbnail. The placement and the tilt of the photos
  are unchanged.
- **Icon buttons on the owner's bar** (#346). Settings, Pause (Resume) and Full screen become icons with a
  tooltip that names the key (`R`, `Space`, `F`); the accessible names and the keys do not change, and an
  anonymous wall still has no bar.
- **The wall's sound button is reachable on a touch screen** (#343). The muted-speaker icon used to hide with
  the idle cursor, which a touch screen never moves; it now stays visible until the screen is activated.
  Mouse behaviour is unchanged.

### Hosts

- **The guestbook messages are moderated in the console** (#345, #350, #352, #355). A Photos | Messages switch
  (`?vue=messages`) with a badge on each side that stays visible, the message in full with its author or
  anonymous, its time and its status, and the decisions the server allows, with undo. Keys `J`, `K`, `P`, `R`,
  `H` and `Z` work on messages and never act on the photo selection. On the phone console a message sits in a
  swipe card (right publishes, left refuses), with "Undo the last decision" per tab and a strip of the last six
  messages on screen, the way to take a message published automatically off the wall from a phone. The console
  uses one event stream for both tabs. An archived event is read-only, an event with the guestbook off has no
  tab, and with automatic moderation the badge counts the messages published since the last visit.
- **The guestbook card on the event page is a summary and a link** (#355). The count on screen, the pending
  badge and a link to the console's Messages tab while the event can be moderated; the full read-only list
  stays for an archived event.
- **A settings drawer on the wall** (#348, #353). The panel opened with `R` becomes a drawer on the left, with
  a row of icons that jumps to a section, each section showing its current value, and visual controls: layout
  tiles, rhythm circles, a miniature of the invitation card at its real scale and corner, ambiance swatches,
  option cards with a switch, challenge chips, and a play button per sound tone. The keys, the settings, the
  per-key saving and the owner-only rule are unchanged; the settings page keeps its own controls.

### Behaviour changes to check before upgrading

- **One migration, applied at boot, 025.** `025_clip_trim` adds two nullable columns to `clip_jobs`
  (`trim_start_ms`, `trim_end_ms`), `NULL` for every existing job and for every upload that sends no range
  (#347). It only goes forward; going back is the restore of the archive taken before the upgrade.
- **`POST /api/events/:slug/clips` accepts two optional fields, `startMs` and `endMs`.** They go together
  (`400 request.invalid` if only one is sent) and a range must be at least one second and at most
  `MAX_CLIP_SECONDS` (`400` `clip.trimInvalid`, `clip.tooShort` or `clip.tooLong` otherwise). A client that
  sends neither behaves exactly as before. The source itself may now be longer than the limit, up to 30
  minutes declared. A range that ends past the end of the source fails the job with the new permanent failure
  `clip.trimOutOfRange`.
- **A too-long video opens the trim screen instead of a refusal.** `MAX_CLIP_SECONDS` and `MAX_CLIP_BYTES` keep
  their names and values; the seconds now bound the part a guest keeps rather than the recording, and the
  bytes bound what is sent. A phone left open across the upgrade keeps refusing a long video until it is
  reloaded.
- **A new runtime dependency, `mp4box` 2.5.0 (BSD-3-Clause)** (#351, #354). It lives in a separate chunk of
  about 205 kB (46 kB gzipped) that is fetched only when a guest sends a trimmed extract, and is not preloaded.
  The upload page's own code grows by about 2.5 kB. No new environment variable.
- **The mosaic layout changes.** The 2x2 hero tile is gone and the layout has six equal cells; a wall that
  uses the mosaic looks different after the upgrade (#357), and a portrait photo shown full screen is no
  longer cropped (#356). Nothing to set.
- **The guestbook card on the event page is now a summary and a link to the console** while the event can be
  moderated; the read-only list stays for an archived event (#355).
- **`guestbook.changed` reaches both the wall's stream and the moderation stream.** It already reached the
  wall; the console now reads it too (#350). It carries no text.

### Documentation, tests and dependencies

- `docs/API.md` describes the `startMs` and `endMs` fields, the failure `clip.trimOutOfRange` and the
  console's single stream, and `docs/DESIGN-SYSTEM.md` the new `Icon` and `Tooltip` components and tokens.
- New guards: unit tests for each rule of the trim (the range, the cut, the fallback), end to end journeys for
  the guestbook console and for a trimmed upload, a geometry journey for the portrait and mosaic fits, and a
  contrast test for the new `--selected-tint` token.
- Dependency: `mp4box` 2.5.0, with its licence checked by the audit (#351). No other dependency changes.

## [3.6.0] - 2026-11-04

Everything merged to `main` after the tag `v3.5.0`: pull requests #315, #316, #317, #318, #319, #320, #321,
#322, #323, #324, #325, #326, #327, #328, #329, #330, #331, #332, #333, #334, #335, #336, #337, #338, #339,
#340 and #341. This is a minor release, the wall batch of the 3 November specs: a settings panel on the wall
itself, the invitation card's size, corner and visibility, a souvenir counter and a new-photo signal, a timed
photo challenge, a sound for each new photo and a wall that alternates with a large photograph. It breaks
nothing that [docs/UPGRADING.md](docs/UPGRADING.md#what-a-version-number-promises) promises to keep, and
**nothing changes on an existing event until its host acts**, but it applies one migration (024), adds public
fields to the wall's read and makes the guests' phones ask the server every twenty seconds while the event has
missions, so read "Behaviour changes to check before upgrading" and
[Upgrading to 3.6](docs/UPGRADING.md#upgrading-to-36) before you upgrade.

### Guests

- **A timed photo challenge on the phone** (#334). While a challenge runs, a band "Photo challenge · 1:42" shows
  above the missions with the mission's sentence and a large "Take up the challenge" button that chooses the
  mission for the next photograph. The countdown follows the server's clock, so a phone with the wrong time is
  not wrong about the time left. No sound, no vibration, no notification, and an event with no missions is
  unchanged.

### The wall

- **A timed photo challenge banner** (#329). "Photo challenge · 1:42" over the mission's sentence, top centre,
  inside the overscan inset; the layouts that fill the screen lay out below it and the invitation card stays
  on screen. It goes ten seconds after the end.
- **A souvenir counter** (#325). "n memories shared" top centre, the server's total of published photos and
  clips (not the length of the window the wall holds); hidden at zero. Off by default.
- **A new-photo signal** (#328). A short "new photo" line under the counter when a published photograph
  arrives; silent at the first read, after a gap of more than two minutes and for a photograph that only came
  back into the window. Off by default.
- **The invitation card, sized and placed by the host** (#319, #321). A scale from 0.8 to 1.5 (never wider than
  40 % of the screen, and lifted for a long link so the QR stays readable), one of four corners, and a switch
  that hides it on a populated wall (the empty wall keeps its invitation).
- **Send time, straight prints, no fast lane** (#320, #322). The caption can show the send time (`HH:mm`, with
  the short weekday when the photograph is not from today); polaroid and clothesline prints can be held at 0
  degrees; and a published photograph can wait for its turn instead of taking the next slide.
- **A sound for each new photo** (#335). One sound at most every five seconds, on a new published photograph,
  never from the event stream. Each screen is activated once, with a click on the speaker icon or the `S` key.
  Off by default.
- **A wall that alternates with a large photograph** (#333). In the mixed mode the wall plays its layout for a
  while, then one large photograph (`spotlight`) for a while, on a clock shared with the server so two
  projectors change together, through a fade (a cut under reduced motion). A screen that names its own layout
  with `L` or `?layout=` leaves the alternation until it is reloaded.
- **A settings panel on the wall** (#317, #318). A bar at the bottom centre (Settings, Pause, Full screen)
  shows while the pointer moves, and `R` opens a panel that closes with Esc, its cross or after 60 seconds
  untouched. It is there only for the owner signed in on that machine; for anyone else there is no bar, no
  panel and no DOM, and `R` does nothing.

### Hosts

- **Wall settings, on the settings page and in the panel** (#315, #318, #320, #322, #323, #326, #327, #330,
  #332, #336, #339, #340, #341). A block "Wall display" on the settings page and the same controls in the
  panel, saved key by key: the layout of the event and the rhythm of the slides (#315, #318), new photos first
  and tilt (#320), the send time (#322), the counter and the new-photo signal under "On screen" (#323,
  #336), the invitation card's switch, slider (0.8 to 1.5, with the marks Petit, Moyen and Grand) and corner
  grid (#340), the alternation of wall and large photograph with its two durations (#326, #327, #339) and the
  sound, with four tones (`chime`, `bell`, `drop`, `pop`), a volume and a "Test" button (#330, #332,
  #341). The panel says what this screen does when it has its own layout and offers "Back to the event setting".
- **Launch a timed photo challenge** (#316, #324, #338). From the missions of the console, or from the "Photo challenge" section of the wall panel: a mission, a duration of 1, 2, 5 or 10 minutes (the API accepts 15 seconds to 30 minutes), "Start as a challenge" and
  "Stop", and the number of answers (published photographs that name the mission inside the window,
  which runs until a minute after the end). Fifty challenges per event; any moderator can launch one from the
  console.

### Behaviour changes to check before upgrading

- **One migration, applied at boot, 024.** `024_event_challenges` adds a new, empty table (`event_challenges`,
  cascade with the event, no personal data) and touches no existing row (#316). It only goes forward; a 3.5.x
  build still reads the database, so going back is the restore of the archive taken before the upgrade.
- **Every new wall setting defaults to today's behaviour: nothing changes on an existing wall until the host
  acts.** The wall keeps its layout chain and its eight-second slide, new photos first and tilt on, no send
  time, no counter, no new-photo signal, the invitation card visible at scale 1 in its usual corner, no
  alternation, and the sound off (tone `chime`, volume 50). A challenge exists only when a host launches one.
- **New public fields on `GET /api/events/:slug/wall`**, all additions, none removed: `serverNowMs`,
  `challenge`, `layoutChosen`, `mixed` (`null` when off, else the two durations in milliseconds, the layout of
  the wall phase and an anchor), `souvenirCount` (`null` unless the counter, the signal or the sound is on),
  `souvenirCounter`, `newPhotoSignal`, `freshLane`, `tilt`, `showTime`, `joinCard` (`visible`, `scale`,
  `placement`) and `sound` (`enabled`, `tone`, `volume`). `GET /api/events/:slug/missions/mine` gains
  `serverNowMs` and `challenge`. The settings of the host gain the `wall` keys, changed by the owner only. A
  wall or a phone left open across the upgrade ignores them until it is reloaded.
- **New routes**: `GET`, `POST` and `DELETE /api/events/:slug/challenge` (a moderator or the owner; `POST`
  answers `201`, `DELETE` is idempotent and answers `204`), and a `challenge.changed` signal on the event
  stream.
- **Load: a guest's phone reads `GET /api/events/:slug/missions/mine` every twenty seconds** (jittered by 15 %
  either way, only while the page is visible and when the tab comes back) **while the event has missions**,
  to learn that a challenge started. That is about ten reads a second for 200 guests, three indexed queries
  each: watch the load at the first large event that sets missions. An event with no missions asks nothing
  more.
- **The wall panel is for the owner, signed in on the projector machine.** A moderator, or a wall nobody
  signed in on, has no panel (a moderator launches a challenge from the console), and the panel's settings
  writes are owner only like the settings page.
- **Sounds are off by default and need a click.** A browser plays a sound only on a page where someone clicked
  or pressed a key: each screen that should ring is activated once (the speaker icon or `S`), and a wall that
  reloads comes back silent until then. The four sound files are synthesised and CC0 (`web/public/sounds/`,
  about 25 kB together) and ship in the image; the content security policy does not change.
- **The mixed wall follows the box's clock.** The phases are computed from the server's time (`serverNowMs`)
  with an offset measured on each read, so two projectors change together even when their own clocks differ.

### Documentation, tests and dependencies

- `docs/API.md` describes the new keys, fields and routes, and `docs/OPERATING.md` the sound activation.
- New guards: contract tests that pin the server's and the browser's copies of the same rule (the slide order
  with `freshLane`, the mixed phase, the invitation card's readability floor), and e2e journeys for the
  souvenir counter and signal and for the mixed wall.
- `scripts/auditPruneScope.test.ts` parses the source tree once per run, which ends its timeouts on CI (#337).
- No new dependency; four CC0 sound files and the script that synthesises them (`tools/sounds/generate.mjs`)
  are added (#331).

## [3.5.0] - 2026-11-02

Everything merged to `main` after the tag `v3.4.0`: pull requests #288, #289, #290, #291, #292, #293, #294,
#295, #296, #297, #298, #299, #300, #301, #302, #303, #304, #305, #306, #307, #308, #309, #310, #311 and
#312. This is a minor release, the six specs of the 1 November batch: a written guestbook, printable QR
supports, a welcome message and a logo, a PDF photo book, per-event statistics and a best-of with a
highlight video. It breaks nothing that
[docs/UPGRADING.md](docs/UPGRADING.md#what-a-version-number-promises) promises to keep, but it applies six
migrations (018 to 023), adds a runtime dependency (`pdfkit`), opens a free-text channel for new events and
writes files outside the event folders, so read "Behaviour changes to check before upgrading" and
[Upgrading to 3.5](docs/UPGRADING.md#upgrading-to-35) before you upgrade.

### Guests

- **A written guestbook** (#295, #301). A guest leaves a short message (500 characters, 8 line breaks, three
  per guest, 500 per event) from a folded card on the upload screen, sees it in their messages with its
  status in words, and can take it back with "Remove this message" while the server allows it. A message
  is accepted while the evening is live and for seven days after it closed. The privacy notice names the
  messages when the host has a guestbook, so every guest is shown it again, and "Delete everything I sent" erases the messages too.
- **The host's welcome message and logo** (#296, #303, #305). A free message (280 characters, 4 lines) and
  the host's logo are shown on the join page and, compact, on the upload screen. The logo is PNG, JPEG or
  WebP (SVG is refused), re-encoded to WebP.

### The wall

- **Guestbook cards** (#310). Every sixth change of photograph, a published message takes the whole screen
  (round robin, the newest 100, 6 seconds plus 60 ms a character and at most 20) and the photographs wait
  under it. The wall shows messages only when the host switched on both `allowGuestbook` and
  `guestbookOnWall`.
- **The empty wall shows the welcome message and the logo** (#296, #305), and neither once photographs
  arrive.

### Hosts

- **A guestbook panel** (#304). Messages are read and decided on like photographs (pending first, publish,
  hide, refuse; any moderator; read only on an archived event). Two switches on the settings page: the
  guestbook, and whether it goes on the wall. **A new event opens with the guestbook on.** The messages
  are in the album ZIP as `guestbook.txt` (#298).
- **Printable table cards and posters** (#290, #291, #307). A print page under the QR card: A6 cards (four
  per sheet), A5 and A4 posters, in black ink or in the event's colour, in the language of the wall, with
  the event's logo at the centre of the QR if wanted. Printed through the browser's dialog; no route and no
  migration.
- **Event statistics** (#294, #297). A page and a tile on the event page: sends per status and per 15
  minutes, guests, reactions, the ten top contributors and, after the evening, how many times the album link
  was opened and its ZIP launched (per day, with no identity).
- **A PDF photo book** (#289, #299, #306, #309, #311). A panel on the event page makes a PDF of the
  published photographs (cover, one or four per page, first names and captions if wanted, up to 300 photos
  and 300 MB), kept seven days, downloaded by a moderator. It goes stale, then 404, as soon as a photograph
  leaves the wall, and is made again on request. Three books per event per rolling day.
- **Favourites and a best-of** (#293, #302, #308). A host stars a published photograph (`F`), downloads the
  favourites as a ZIP, pre-selects the twenty most liked and asks for a highlight video (3 to 60 photographs,
  4 seconds each, 1280x720 MP4, no audio) that is played and downloaded from the panel.

### Operators

- **A client can be switched off for photo books** (#299). `NEW_CLIENT_BOOKS_ALLOWED` is the default a new
  client starts with and the console shows "Photo books (PDF) allowed" per client; the book routes
  answer `403` when it is off.
- **Take down one guestbook message** (#312), on the Retrait screen, with the photograph's contract: by
  identifier alone, a mandatory reason, step-up, one audit line written before the message moves. The
  operator is never handed the text; the message keeps counting toward its guest's three.

### Behaviour changes to check before upgrading

- **Six migrations, applied at boot, 018 to 023.** They only go forward; a 3.4.x build still reads the
  database, so going back is the restore of the archive taken before the upgrade, which undoes all of them.
  - `018_event_stats_counters`: a table of per-day counters for album-link opens and ZIP launches (#297).
  - `019_guestbook_entries`: the guestbook table and its indexes (#295).
  - `020_photo_highlights`: one nullable column, `photos.highlighted_at`, and a partial index (#293).
  - `021_highlight_reels`: the `highlight_reels` table, one row per event (#302).
  - `022_album_books`: `album_books`, `album_book_requests` (which keeps the daily count when a book is
    deleted) and `clients.books_allowed` (#289).
  - `023_audit_subject_guestbook`: **rebuilds the append-only `audit_log` table** to widen its
    `subject_type` `CHECK` list with `guestbook` (#312). Every row keeps its `seq`, the sequence counter is
    carried over so a pruned number is never handed out again, and the indexes and the three triggers are
    recreated as they were.
- **The guestbook is on for new events and off for existing ones.** An event created after the upgrade has
  `allowGuestbook` on (in manual moderation every message waits for the host); an event created before reads
  it as **off**, and `guestbookOnWall` as on, until its host changes it. The wall shows messages only when
  both `allowGuestbook` and `guestbookOnWall` are on and at least one message is published. A host who does
  not want a free-text channel unticks the box in the settings.
- **New optional settings, none required** (defaults in `src/infrastructure/config/schema.ts`,
  documented in `.env.example`): `BOOK_ENABLED` (`true`), `BOOK_MAX_PHOTOS` (300), `BOOK_MAX_BYTES` (300
  MiB), `BOOK_TTL_DAYS` (7), `BOOK_MAX_TOTAL_BYTES` (2 GiB), `BOOK_MAX_WAIT_MINUTES` (10),
  `BOOK_MAX_PER_EVENT_PER_DAY` (3), `REEL_ENABLED` (`true`), `REEL_MAX_PHOTOS` (60, at most 120),
  `REEL_SECONDS_PER_PHOTO` (4, 2 to 8), `REEL_MAX_OUTPUT_BYTES` (150 MB), `MAX_QUEUED_REELS` (2) and
  `NEW_CLIENT_BOOKS_ALLOWED` (absent means allowed). `BOOK_ENABLED=false` and `REEL_ENABLED=false` turn the
  functions off, read at boot. The guestbook adds no variable: its ceilings are fixed.
- **Disk: books and montages are not backed up.** Finished books live in `<MEDIA_ROOT>/.books/`, outside the
  event folders and the backups, up to `BOOK_MAX_TOTAL_BYTES`: budget the disk for them. A finished montage
  counts against the event's quota and its client's, and is not in the backup either. Both are made again on
  request, and the purge of an event deletes them.
- **A new runtime dependency, `pdfkit`**, and four fonts shipped with the server (Noto Sans and Noto Serif,
  Regular and Bold, SIL Open Font License; `NOTICE` and `docs/LICENCE.md` say so). They are copied to
  `dist/server/fonts` by `build:api`; the image carries them.
- **The box works harder after an event.** The queue worker renders a montage after any clip, one encoder at a
  time, and the PDF of a book is built in the server process (about 250 MB of memory for 300 large
  photographs in the spike of #306). A box already short of memory should watch the first book.
- **New fields, all optional for a client, none removed**: `brand` (welcome message and logo) on join, wall,
  `photos/mine` and the host's settings; `allowGuestbook` and `guestbookMaxLength` on join; `allowGuestbook`
  and `guestbookOnWall` in the settings; `guestbook` on the wall; `messages` in the answer of
  `DELETE /guests/me`; `highlighted` on the moderation DTOs; `engagement` on the statistics DTO; `booksAllowed`
  on the client. `GET /highlights` now answers `{ count, reel }`. A phone or a wall left open across the
  upgrade ignores them until it is reloaded. Rolling back to 3.4.x drops the welcome message and the logo at
  the next settings save.
- **Two things are counted that were not**: album-link opens and ZIP launches, per event and per day, with no
  address, browser, link or guest identifier (`docs/SECURITY.md` §9; "no telemetry" is kept).

### Documentation, tests and dependencies

- `docs/API.md` describes the new routes and fields, `docs/SECURITY.md` the data inventory and flows,
  `docs/OPERATING.md` where the books live, backups, expiry and privacy, `docs/FEATURES.md` the book, and
  `docs/ARCHITECTURE.md` the new ports. The README was refreshed (#288).
- New guards: `bookInvalidation.guard.test.ts` and `reelInvalidation.guard.test.ts` fail the build when a
  path that removes a photograph forgets to retire the book or the montage, `printKitContract.test.ts`, and
  the contract suites of the new repositories. New e2e journeys cover the print kit, the brand, the book and
  the best-of.
- Dependencies: `pdfkit` 0.20.2 (runtime, MIT) and `@types/pdfkit` (dev) (#300); `@zxing/library` 0.23.0
  (dev, Apache-2.0), only to decode the printed QR in the e2e (#292).

## [3.4.0] - 2026-10-31

Everything merged to `main` after the tag `v3.3.0`: pull requests #279, #280, #281, #282, #283 and #284
(the last five landed together through the merge train #285). This is a minor release, from the UX review
of 2026-10-30: it breaks nothing that
[docs/UPGRADING.md](docs/UPGRADING.md#what-a-version-number-promises) promises to keep, applies no
migration and adds no setting. It does change what guests, the room and hosts read and press, adds three
fields to existing responses and makes a guest's phone ask the server more often while a photo waits, so
read "Behaviour changes to check before upgrading" and
[Upgrading to 3.4](docs/UPGRADING.md#upgrading-to-34) before you upgrade.

### Guests

- **The phone tells the guest to look up** (#280). While at least one of their photos waits for the host,
  the upload screen re-reads the guest's list about every nine seconds. When a photo goes live it says
  "Approved! It is about to appear on the screen: look up.", develops the photo and, where the
  browser has one, vibrates briefly. Found on coming back to the tab, it reads "It has been on the screen." and
  does not buzz. This is a poll, not a push notification.
- **Leaving the upload screen mid-send no longer loses photos** (#279). What is still owed, the Back button
  included, is handed to the offline queue with the batch's caption and mission instead of being dropped.
  While photos are sent, the link to the evening's photos stays focusable but inert and a status line says
  how far the batch is ("Please wait, sending (3/8)").
- **Clearer states on the upload screen** (#279). The badge before sending is "Ready" ("waiting" now only
  means the host's validation); a stored photo says "Will go as soon as the network is back"; the summary says
  the photos are ready and nothing has left the phone until "Send" is pressed. On a browser without
  Background Sync (every iPhone) the offline notice asks to keep the page open instead of saying it can be
  closed.
- **A closed evening is a calm card, not a warning** (#279): "That’s it for tonight. Thank you for your N photos! The organisers will share the album." (the count leaves out refused photos). An archived feed
  says to ask the organisers for the album link.
- **The caption is emptied after a batch that left for good** (#279), and kept after any failure; what the
  guest typed for the next photos while the batch was on its way is kept too.
- **No empty "Your uploads" card, and no "Delete everything I sent", before the first photo**
  (#279). The erasure stays reachable from the privacy notice.

### The wall

- **A photo that has just been published takes the next slide** (#280), instead of waiting for a lap of the
  playlist. At most three in a row, then one photo of the rotation; among the waiting photos the oldest goes
  first and the author on screen gives way to another, so a burst from one table cannot own the screen. The
  rotation resumes where it was and a short playlist no longer puts the same face on the wall twice. The
  host's arrows still step through the list. In the mosaic, polaroid, clothesline and collage a fresh photo
  goes into the next slot to turn and no other slot moves; the filmstrip draws the planned slides.
- **"First photo from Julie"** (#280) under the first photograph a named guest has on the wall (in French, "de" becomes "d'" before a vowel), the first time that slide comes up. Spotlight, polaroid, clothesline and split
  only: the mosaic, filmstrip and collage caption no single photo. Never for a clip, an anonymous sender or
  the host, and not at all when the wall's read of published photos was cut short.
- **The wall keeps the screen awake** (#281): it asks the browser's Screen Wake Lock at load and again when
  the tab comes back, and its help (`?`) says to turn off the computer's sleep when the browser refuses. The
  mouse arrow disappears after three seconds without movement.
- **The wall before and after the evening** (#281). A wall not served yet (draft or unknown address) is a
  calm screen, "This screen will switch on by itself as soon as the event opens.", and lights up by itself. On
  a closed evening the corner card, the code, the QR and the host's missions are gone and the empty wall says
  "Thank you for coming!". Under the code, "or type K7P2QX at app.eventslide.fr" says where to type it.
- **Escape no longer hides the QR; Q does** (#281). Escape closes the help only. `Q` hides the corner QR, as
  the card's own button does, for at most ten minutes; `Q` does nothing on the empty wall or on a closed
  evening.
- **A lost stream is quiet at first** (#281): nothing for 60 seconds, then a small dot with no text, and
  "New photos waiting for the network" after three minutes.

### Hosts

- **Archiving and opening ask first** (#283). "Archive" asks for a confirmation (the screen stops, the
  settings freeze, it is final, the album stays downloadable) and is offered from a draft or an ended
  evening only, no longer beside "End the event". "Open to guests" asks once, lightly. The event
  page and the dashboard share the behaviour.
- **One toast per move** (#283): opened, ended, reopened, archived. A new code says that the printed QR codes
  and the link already sent stop working, and offers "Print the new QR".
- **"Open the screen" from the draft on** (#283), with the line that it lights up by itself once the evening
  is open, and a five-step checklist (create, print, plug the screen in, open, test from another phone).
- **"After the event"** (#283): once the evening is ended or archived, a card leads the page with the way to
  the album link and the album download (moderators get the download only).
- **The automatic opening and ending are shown beside the badge** (#283), "Opens automatically at 18:00",
  "Ends automatically…", with a warning when a schedule was discarded.

### Moderators

- **Z undoes a publication** (#282), on the desktop console as on the phone: the notice reads "1 photo published · Undo" and Z takes the photo off the wall. With nothing to undo, Z says "Nothing to undo.".
  After refusing from "Waiting", the notice offers "See Rejected".
- **Take a photo off the wall from the phone** (#282): a strip "Latest photos on the screen" (the six latest
  published) with one action, "Take off the screen", which says the photo stays in the album.
- **Buttons that cannot trap or lie** (#282). A photo shows exactly the decisions its status allows, as the
  server says it, so none ends in `409 photo.illegalTransition`; a key with nothing to do says why instead of
  a red toast. Decisions are ordered publish, hide, refuse. The publish button is worded for where the photo
  comes from ("Put back on the screen", "Publish anyway"), and what each removal costs a guest is said
  under the buttons.
- **"Reject (N)" on three photos or more asks first** (#282) when at least one is not on the wall, since
  nothing takes back the refusal of a waiting or hidden photo. A batch of published photos is undone by the
  notice, as before. A photo another moderator moved meanwhile is skipped.

### Wording

- **One lexicon in the five languages** (#279, #281, #283, #284). The live event is "the event", never "the gallery" ("Join the event" where it said "Join the gallery"); "album" is what is left after it. The host page says "Event code" (it said "Access code") and "Link for your guests" (it said "Invitation link", which now only means opening an account). The lifecycle pairs are Draft / "Open to guests", Live / "End the event", Ended / "Reopen", Archived / "Archive" ("Close the event" is gone), and the operator's console uses the host's status words. "Kraft" is now "Ambiance colour". "Console" means the operator's console only. French, German, Spanish and Italian follow (soirée, Feier, fiesta, serata). A new test,
  `vocabulary.test.ts`, fails when a retired word comes back.

### Behaviour changes to check before upgrading

- **No migration and no new setting.** Nothing changes in `.env`. A 3.3.x build still reads the database, so
  going back is the usual restore of the archive taken before the upgrade, with nothing migrated to undo.
- **Three fields are added to existing responses** (optional for a client, none removed):
  `firstFromGuest` on each item of `GET /api/events/:slug/wall` (#280), `acceptsGuests` on the same
  response (#281) and `allowedDecisions` on each row of the moderation queue (#282). A script that compares
  these responses to a fixed shape sees extra keys; a client that does not read them keeps working, and a
  wall that does not receive `acceptsGuests` treats the event as open.
- **A guest's phone polls `GET /photos/mine` while a photo waits** (#280). About every nine seconds (give or
  take two, every thirty after five minutes), only while a photo is pending and the tab is visible, once on
  coming back to the tab, and never more than one at a time. The route has no rate limit of its own and has
  not been load-tested at the size of a large room: a hundred guests with a photo waiting is about eleven
  reads a second. If your events are larger, watch the load at the first one.
- **The wall plays published photos in a new order** (#280): fresh photos first, three at a time. Two
  projectors on the same list still agree, and the host's arrows are unchanged. Nothing on the wire
  announces it.
- **A closed evening takes the join card, the code, the QR and the missions off the wall** (#281). A host who
  closed an evening and expected the QR to stay up for latecomers will find it gone; reopen the evening for
  that.
- **Escape does not hide the QR any more** (#281): a venue that was told to press Escape now needs `Q`.
- **Archiving asks for a confirmation and is no longer offered on a live event** (#283): end the evening
  first. This is the console only; the API is unchanged.
- **The wake lock needs a visible tab and a browser that grants it** (#281). Where it is refused, turn off
  the computer's sleep, as before.
- **The words changed** (#279, #281, #283, #284): "event", "album", "Event code", "End the event", in five languages. A printed guide, a screenshot or a host's own instructions that quote "gallery", "Access code" or "Close the event" no longer match the screens.

### Documentation, tests and dependencies

- `docs/API.md` describes the three new fields, the order of play, the polling of `/photos/mine` and the
  absence of a rate limit on it; ROADMAP §9.4 is rewritten (Z undoes a publication).
- New guards: `slideOrderContract.test.ts` (the web copy of the order rule equals the domain's, line for
  line), `vocabulary.test.ts`, and tests for the hand-over to the outbox, the poll, the wake lock, the outage
  stages and the allowed decisions. No dependency changes.

## [3.3.0] - 2026-10-30

Everything merged to `main` after the tag `v3.2.0`: pull requests #271, #272, #273, #275, #277, #274
and #276. This is a minor release: it breaks nothing that
[docs/UPGRADING.md](docs/UPGRADING.md#what-a-version-number-promises) promises to keep. It applies
three migrations (015, 016 and 017), lowers the default of `AUDIT_RETENTION_DAYS` and shows every guest
the privacy notice again, so read "Behaviour changes to check before upgrading" and
[Upgrading to 3.3](docs/UPGRADING.md#upgrading-to-33) before you upgrade.

### Operator: remove without viewing

- **Take down a photograph or a whole event, by its id, without seeing it** (#275, review S5). The
  operator takes down or restores a photo or an event, and holds or releases an event's purge, through six
  routes under `/api/site`. Each needs the operator's second factor, a fresh step-up and a written reason,
  and none answers with an image, a caption or a name. A taken-down photo leaves the wall, the guests'
  feed, the shared gallery, the host's pages and the media route at once, and its bytes are kept. A
  taken-down event answers as an unknown one, the host's own pages included. A held event is skipped by
  the retention sweep and refuses every deletion; the refusal is a generic failure, so the host is not
  told. Each act writes one audit line that stays out of the client's own trail.
- **A "Takedown" page in the operator's console** (#277). The operator finds an event from its address,
  join code, slug or exact name, or a photo from its id, sees only ids, a status and badges, and acts on it
  with a reason and a confirmation that names the target. The lookup is limited to 10 a minute per account
  and 30 per address, and logs the length of what was searched, never the text.
- **A suspended client's members no longer read photographs** (#275): the grid, the moderation queue,
  the album download and the media route answer `403 client.suspended`.

### Guest

- **A guest can erase everything they sent** (#274, roadmap §5.2): a button under "Your uploads", behind a
  confirmation, removes their photos and clips (files included), reactions and name from the wall, the feed
  and the host's pages at once. It works after the host revoked the guest, from a screen that says their
  access was withdrawn. The confirmation says it does not reach copies the host kept or downloaded from the
  shared gallery. A photo the operator took down is kept as evidence, and the guest's record stays
  without its name until it goes.
- **The privacy notice names the guests' feed** (#273): the other guests see a published photo, with the
  sender's first name, in "Photos from the evening". It also says a guest can erase what they sent
  (#274).

### Accounts and terms

- **An account can delete itself** (#276) on a box with `SITE_ADMIN=on`, from "Delete my account" in the
  account menu, behind the password and the authenticator's code when there is one, rate-limited like
  the second factor. The refusals are the operator's (an account that still owns an event, wrote media,
  reviewed photos or is a client's last owner) and say what to do next.
- **The proof that an account accepted the terms is kept on the account** (#276, migration 017): the
  version and the instant, copied from the audit log for existing acceptances, shown to the operator in
  the accounts list, and removed with the account.

### Look

- **The panes' glass material is retired** (#272, ADR 0012). It was invisible within the legibility rule.
  The "Panel material" setting goes, panes paint the opaque tier they already showed, and the
  wall's render budget loses its glass rung.

### Behaviour changes to check before upgrading

- **Migrations 015, 016 and 017** (#275, #277, #276) add nullable columns and indexes and copy the latest
  terms acceptance from the audit log. A 3.2.x build still reads a migrated database but would serve again
  what the operator took down: go back by restoring the archive, not by running 3.2.x on it.
- **`AUDIT_RETENTION_DAYS` defaults to 365** (it was 1095) (#276). A box that never set it deletes audit
  lines older than a year at the first sweep after the upgrade, and logs one warning naming the variable
  at boot before that. Set `AUDIT_RETENTION_DAYS=1095` before upgrading to keep them.
- **Every guest is shown the privacy notice again** (#273, #274): its revision changed.
- **An event's theme no longer carries `material`** (#272). Responses drop the field;
  `PATCH /api/events/:slug/settings` still accepts and ignores it.
- **A suspended client's members get `403 client.suspended`** on photographs (#275), where they read them
  until 3.2.
- **A failed purge no longer keeps the event's row for a retry** (#275): the row goes first, so that a hold
  can never be overtaken, and media a failed deletion leaves behind is collected by the orphan sweep.

### Documentation, tests and dependencies

- The README links the website and the hosted instance (#271).
- The legal-side documents (SECURITY.md §25, API.md) describe the operator's levers, the year-long
  browser cache of media, and that a takedown does not imply a purge hold.

## [3.2.0] - 2026-10-29

Everything merged to `main` after the tag `v3.1.0`: pull requests #261, #263, #265, #266, #264, #267
and #269. This is a minor release: it adds four settings, changes what the guest limits count and
brings back the violet as the product's own look, and it breaks nothing that [docs/UPGRADING.md](docs/UPGRADING.md#what-a-version-number-promises) promises to
keep. There is no migration and nothing has to change in `.env`, but read "Behaviour changes to check
before upgrading" and [Upgrading to 3.2](docs/UPGRADING.md#upgrading-to-32) if you set any upload,
reaction or join limit.

### Look

- **The violet "EventSlide" is the product's own look again** (#269, ADR 0010 amended 29/10): the
  3.0 palette (a slate ground, a lavender accent), now an ambiance of its own, `eventslide`, first in
  the list and the default. The Guinguette stays, as an ambiance a host picks like the others.
- **The glass shows** (#269): the default look paints a static aurora (violet, indigo, plum) behind
  the page, and its panes are translucent over it: the tint is the lowest that keeps every text bar
  (0.80 over a photograph, 0.61 over the aurora, where 3.1 had 0.96 and 0.93), and the backdrop is
  dimmed before the blur (`--glass-brightness`, 0.32) so that a bright photograph behind a pane
  cannot defeat it. The light ambiances (Noces, a light "Custom") do not dim. Settings → Panel material
  now shows a clear difference between glass and opaque, and reduced transparency or more contrast
  still make every pane opaque.
- **A full-width button wraps its label and a badge is never wider than its row** (#269), so the
  guest's page stays inside a 320 px screen with text at 200 % in the system face.

### Guest

- **The composer is compact** (#261): the caption and the video option fold under two labelled
  buttons instead of taking the screen before the first photo, the settings stay one tap away and
  say what they hold, and a 320 px phone no longer scrolls sideways. A long word in a button or a
  label breaks instead of overflowing.
- **A sent batch folds into one summary line** (#263): once every photo of a batch has arrived, the
  queue shrinks to a line that says how many were sent, with "See my uploads", which scrolls to the
  guest's list and flashes the new photos there, and "Details", which brings the rows back. A batch
  folds only once every photo has arrived: while one is sending or has failed, every row stays.
- **The pinned upload pane stands out from the list** (#266): a lit top edge, a shadow cast upward
  and the list fading under it, in light and dark ambiances, so it reads as above the page rather
  than mixed with it.

### Behaviour changes to check before upgrading

- **Upload and reaction limits count per guest, not per address** (#265, review S1).
  `UPLOAD_RATE_LIMIT_PER_MINUTE` (12) and `REACTION_RATE_LIMIT_PER_MINUTE` (30) keep their figures but
  now bound one guest of one event; through 3.1 a whole venue behind one Wi-Fi address shared them.
  Two new settings bound the address as a flood ceiling checked before the guest is identified:
  `UPLOAD_RATE_LIMIT_PER_IP_PER_MINUTE` (default 300) and `REACTION_RATE_LIMIT_PER_IP_PER_MINUTE`
  (default 600). Left unset, each is raised to the per-guest figure if that is set higher.
- **`JOIN_RATE_LIMIT_PER_MINUTE` defaults to 200** (it was 20) (#265), so a room of guests arriving
  together from one address is not refused. A value you set yourself is kept.
- **Upload slots are taken per event, after the guest is identified** (#264, review S2). A request
  without a valid guest token no longer takes one of the `MAX_CONCURRENT_UPLOAD_REQUESTS` slots, and
  one event can hold all but one of them: the new `MAX_CONCURRENT_UPLOAD_REQUESTS_PER_EVENT` defaults
  to one less than the box-wide figure (3 of 4), and the boot refuses a value above it. An event alone
  on a box now gets three slots instead of four.
- **An upload body that does not arrive in time is ended** (#264). The new
  `UPLOAD_BODY_TIMEOUT_SECONDS` (default 600) answers `408 upload.timedOut` and closes the connection,
  so a slow or stalled guest gives its slot back; the guest's phone sends it again. Behind a reverse
  proxy, give the proxy a body read timeout above this figure.
- **Every screen goes back to the violet** (#269). An event whose theme names no ambiance (every event
  created before 3.1.0), or the prototype's `darkroom`, reads as `eventslide`. An event saved on
  3.1.0 names `guinguette` explicitly, even if its host never chose it, because the Guinguette was
  3.1's default: it stays on the Guinguette until its host picks another ambiance in Settings →
  Ambiance. The birthday and conference templates start on `eventslide` again.
- **A host's venue photograph under the default look is heavily veiled** (#269): the coat over it is the
  lowest that keeps the inks legible over a white photograph, 90 % of the surface colour.
- **No migration runs, and the schema is the one of 3.0.0.**

### Documentation, tests and dependencies

- CI runs on `push` for `main` only, so a pull request's commit runs the suite once (#267).
- The accent-label contrast sweep has a 30 s bound, and the 360x640 empty upload pane is held to the
  share CI's Linux fonts measure (#261, #264).

## [3.1.0] - 2026-10-29

Everything merged to `main` after the tag `v3.0.0`: pull requests #244, #245, #246, #247, #248,
#250, #251, #252, #249, #253, #258 and #254 (the last carrying #259, which was merged into it).
This is a minor release: it adds, and it breaks nothing that
[docs/UPGRADING.md](docs/UPGRADING.md#what-a-version-number-promises) promises to keep. It is
the first release since 3.0.0 to change how every screen looks, so read "Behaviour changes to check
before upgrading". There is no migration, no new environment variable and nothing to set.

### Ambiances

- **Every event wears an ambiance** (#254, ADR 0010): a closed pack of surfaces, inks, display faces
  and ornaments that the guest's phone, the wall and the host's pages for that event wear. An
  event's theme gains a required `ambiance` beside the accent, the font pairing, the frame and the
  material. Six are designed:
  - **Guinguette**, the default and now the product's own look: wood-brown, cream and kraft, over a
    photograph of a garden's string lights, with filament bulbs along the top of the guest's page,
    gingham along the bottom and sent photos shown as tilted prints.
  - **Riviera** (navy, a sail's white, a sea at sunset, breton stripes), **Champs d'or** (earth and
    honey, tall grass in golden light, linen), **Bivouac** (night blue and ember, a campfire under
    stars, tartan), **Cabaret** (ebony and champagne gold, a velvet curtain, art-deco lines) and
    **Noces**, the one light ambiance (white and ivory, wine-grey inks, crimson, red roses on white
    paper).
  - The settings page picks one. Three event templates now choose one for the host: the wedding
    starts on Champs d'or, the party on Bivouac, and the birthday and the conference on the
    Guinguette.
  - The accent hue, font pairing and frame a host chose still apply on top, and a chosen accent wins
    over the ambiance's own. The status colours are the same in every ambiance.
- **"Custom", an ambiance the host makes** (#254, merged from #259, ADR 0011).
  `ambiance: "custom"` carries a `custom` object, `{ "ground": "light" | "dark", "groundHue": 0 to
359, "faces": one of the six }`, which is required with `custom` and refused with any other
  ambiance (`400 eventTheme.customRequired`, `eventTheme.customNotAllowed`,
  `eventTheme.customInvalid`). The host chooses on a simulation page,
  `/admin/events/:slug/settings/ambiance`, which draws the real guest upload screen and the real wall
  with the draft, and stores nothing until "Save". Every colour is derived from the two angles
  at fixed lightness and chroma, and a test sweeps every ground hue at both polarities against the
  contrast bars, so a host cannot make a screen unreadable. Any accent hue may be chosen on a
  "Custom" event: it answers to the contrast bars and not to the distance from the status
  colours, which every designed ambiance keeps.
- **Bundled faces and photographs** (#254): five open-licence (SIL OFL) families as `woff2` files in
  the build, Bricolage Grotesque, Fraunces, Instrument Serif, Playfair Display and Poiret One, with
  their licences in `web/public/licenses/`, and six photographs, one per designed ambiance (Unsplash
  licence, credited in `web/public/licenses/PHOTOS.txt`). Nothing is fetched from another host.

### Wall

- **A seventh layout, `clothesline`** (#254): up to five prints hung on a twine by wooden pins, each
  cropped to a print's 4:5 window and captioned on its mat, the newest a little larger. A video clip
  shows its poster, as in the polaroid layout. `?layout=clothesline` or the `L` key selects it;
  no ambiance makes it the default, so a wall opens on the layout its host chose (`docs/API.md`).
- **Every ambiance paints a ground of its own on the wall** (#254), under a legibility grade that a
  test measures against the shipped photograph.

### Host console

- **The host's own photograph of the venue** (#254, ADR 0010 decision 11, `docs/SECURITY.md` section
  24). An owner may replace the ambiance's bundled photograph with one of their venue:
  `PUT /api/events/:slug/venue-photo` (one `photo` part of a multipart request) and
  `DELETE /api/events/:slug/venue-photo`, each answering the full event, and
  `GET /api/events/:slug/venue-photo/:hash` for the bytes. The file is identified from its bytes,
  rotated upright, stripped of every metadata block (its GPS position included), resized to at most
  1600 px and stored as WebP of at most 1 MiB, named by its SHA-256. A host sees it on a draft; a
  guest and the projector see it while the event serves its wall; every refusal on the read is the
  same `404 venuePhoto.notFound`. An account may upload ten an hour (`429 rate.limited`). It is not
  counted against the event's byte quota. `theme.groundUrl` says where it is.
- **A way back to the events list from every host event page** (#247): a breadcrumb,
  "Your events" then the event then the page, on the event page, both moderation screens and the
  settings page, and a "Your events" entry first in the Compte menu. These pages, and the guest's
  welcome after a scan, wear the event's ambiance (#254); the console takes its surfaces and inks, not
  its accent, pairing or frame.
- **The event page's actions are navigation tiles** (#246): "Open the screen" and "Moderate" as two large
  tiles, "Moderation on a phone", "Settings" and "Download the album" as three compact ones. Same
  links, same names.
- **Each event template previews its theme on the create form** (#245): a decorative miniature in the
  template's accent, typography and corner radius.
- **A moderator is no longer offered what would be refused** (#251). Each row of `GET /api/events`
  carries the caller's `role` (`owner` or `moderator`), and the console leaves out the lifecycle
  buttons (go live, close, archive) and the "Settings" tile for a moderator.
- **The console's pages lead to each other** (#251): the two moderation consoles link to one another, a
  failed load offers the events list besides "Try again", a clipboard that refuses says so and selects
  the address, and "Open the screen" opens the wall in a tab of its own.
- **Accounts and the operator console are reachable** (#252): "Account security" in the Compte menu, a
  warning before leaving the recovery codes or a once-only link, "Your events" and "Client space" in
  the operator console's header, a landing that depends on the account (a moderator of one event opens
  its queue, an operator with nothing else opens `/admin/site`), `/login` while signed in sending the
  visitor on, and Back returning to the previous step of a sign-in.
- **An expired session is said, not hidden** (#248): a `401 auth.required` raises a banner, "Your session has expired.", over the page, which stays where it was with its unsaved form.

### Guest

- **A guest who joined before a change of look sees it without joining again** (#253).
  `GET /api/events/:slug/photos/mine` now carries the event's `theme`, read on every request, and the
  upload screen and the guest feed repaint with it: one repaint if it differs, and no extra request.
- **The installed app reopens on the evening** (#250). The device remembers the last event it joined,
  and `/join` with no code resumes it in the installed app only; a browser tab still opens on an empty
  code entry. "Not your event?" forgets it. What is stored is under "Behaviour changes".
- **A guest is no longer left at a dead end** (#248, #250): a closed, archived or suspended gallery says
  so instead of offering to retry, an invalid join code says the evening may not be open yet or may be
  over, `/e/:slug` goes to the upload screen, the gallery viewer closes with the Back gesture, `/about`
  has a Back control, and every crash screen has a way home. A stale bundle reloads the page once, and
  the wall retries a crash by itself after 15 seconds.

### Behaviour changes to check before upgrading

- **Every screen changes its look, the console and the sign-in page included** (#254). The product's
  own look moves from a slate ground and a lavender accent to the Guinguette. An event whose stored
  theme names no ambiance, which is every event created before this release, reads as the
  Guinguette, and so does one stored with `darkroom`, the name of a prototype: it is written back as
  `guinguette` the next time its settings are saved. Nothing is migrated and nothing is lost, but the
  guest's phone and the wall of an event you care about will look different at the next reload: open
  it before the evening.
- **The accent hue 305, the old violet, now means the ambiance's own accent** (#254). 305 is the
  default hue, and the one the birthday template sets. An event that has it (every event that never
  chose a colour) shows the Guinguette's kraft where it showed violet, and violet itself can no longer
  be chosen. Any other hue is unchanged.
- **`ambiance` is required in the `theme` of `PATCH /api/events/:slug/settings`** (#254), as `material`
  is: a theme without it is `400 request.invalid`, so that a tab opened before the upgrade or a script
  cannot undo the host's choice by omission. Send `ambiance` (`guinguette` is the default) and send
  `custom` only with `ambiance: "custom"`. A settings request with no `theme` is unchanged, and
  `groundUrl`, which `GET` now answers inside the theme, may be sent back and is ignored.
- **No migration runs, and the schema is the one of 3.0.0.** The venue photograph is one more field of
  the event's settings JSON (`venuePhoto`, a digest or `null`), and `ambiance` and `custom` are two
  more fields of its theme: a row without them reads as no photograph and the default ambiance. Back
  up before you upgrade, as always; the older build does not know the new fields.
- **A new kind of file lives under an event's media** (#254): the venue photograph, at
  `<event>/ground/<ab>/<digest>.webp`, the media variant `ground`. The backup counts it as referenced
  and not as an unreferenced file, `npm run purge` and the hourly orphan sweep leave it alone while
  the settings name it, and purging the event removes it. A restore from a backup that lacks the file
  leaves settings that name bytes which are gone: the page then shows its grade over no photograph
  until the host removes it.
- **New answers on existing routes, all additive** (#251, #253, #254): `role` on each row of
  `GET /api/events`; `theme` on `GET /api/events/:slug/photos/mine`; `ambiance`, `groundUrl` and, for
  "Custom", `custom` in every theme the API answers; and `clothesline` among the wall's layouts.
  A client that rejects unknown fields or values must accept them.
- **The guest's phone keeps one new entry in `localStorage`** (#250): `eventslide.guest.last`, which
  holds what the session already holds in `sessionStorage` (the event's public settings, the display
  name the guest gave or `null`, the state of the privacy notice) and the time it was written. Never
  the device token. The next join replaces it, "Not your event?" or a `401` on the guest's
  own read deletes it, and it expires after 36 hours, the guest cookie's life.
- **Small changes to the web app's addresses and requests** (#247, #248, #251, #252): `/admin/events`
  redirects to `/admin`, `/e/:slug` to `/e/:slug/upload`, "Open the screen" opens a new tab, and the
  sign-in page reads `GET /api/auth/me` once, to send a visitor who is signed in on.

### Release pipeline

- **The signature checks of the release have a limit and keep their evidence** (#244, #249). The step
  "Verify what was just signed, as a user would" hung until the job's limit for `v3.0.0`, three times,
  and a cancelled job keeps no log. Each `cosign verify` and `verify-attestation` now runs under
  `timeout -k 10 300`, with `--verbose`, no stdin and all of its output in files under
  `$RUNNER_TEMP/cosign-diag`; a snapshot of the process tree is taken after each check and at 240
  seconds while one runs; the step has its own limit of 12 minutes, below the job's 15; and a last
  step uploads that folder as the `cosign-diagnostics` artifact for 14 days, whatever happened. The
  "Verification for" summary and the verified payload are printed as before, and `sign` and `attest`
  are unchanged. `scripts/releasePipeline.test.ts` holds each of these.

### Fixed

- **The guest's upload pane no longer covers "Your uploads"** (#258). The pane at the bottom of the upload
  screen (queue, picker, caption, video, send) was `position: sticky` and grew with every photograph:
  on a 375 by 667 phone it was already as tall as the screen with one, so it covered every row and its
  own top could not be reached. It stays pinned only while it fits, and is in the flow when it is too
  tall.
- **A guest's phone kept the old theme after the host changed it** (#253): the upload screen and the
  guest feed painted the theme stored when the guest joined (see "Guest").
- **Back after a crash lands on a screen that renders** (#248): the error boundary resets when the
  address changes, and a lazy chunk that failed to load is retried by reloading, because `React.lazy`
  caches a rejected import.

### Documentation, tests and dependencies

- ADR 0010 (event ambiances, and the Guinguette as the product's own look) and ADR 0011 ("Custom"); `docs/SECURITY.md` section 24 (the venue photograph as an upload surface); `docs/API.md`
  (the venue-photo routes, `theme`, `role`); `docs/DESIGN-SYSTEM.md` (the ambiances, the clothesline,
  the navigation tiles, the icon stroke token) (#245, #246, #254).
- The ambiances are held to the root's contrast bars: a sweep of every "Custom" ground hue at both
  polarities in `tokens.contrast.test.ts`, and the text over each bundled photograph in
  `scripts/ambianceGround.test.ts`. The wall's twelve visual baselines were re-rendered together in
  #254. No dependency was added or changed.

## [3.0.0] - 2026-10-27

Everything merged to `main` after 2.1.0: pull request #104 on, and three older ones that were
merged after it (#52, #93 and #94), plus this release's own preparation and the 2026-10-27 merge
train (#241). The work before it
is in the 2.1.0 entry, the last release under the GPL-3.0. This is a major release: it changes
the licence, and it breaks things for an existing installation, which `### BREAKING` lists.
[docs/UPGRADING.md](docs/UPGRADING.md#upgrading-to-30) says in which order to do what.

### Licence

- **EventSlide is now licensed under AGPL-3.0-only**, where it was GPL-3.0 (#110).
  3.0.0 is the first release under it. `LICENSE` is the Free Software Foundation's text,
  unmodified. `package.json`, the lockfile root and the image's
  `org.opencontainers.image.licenses` label all say `AGPL-3.0-only`. A new `NOTICE` carries the
  copyright line and names sharp, libvips and ffmpeg as components that stay under their own
  licences.
- **Nothing published before stays anything but GPL-3.0.** Every commit up to and including
  `5c2607380ebb18045a14cae979bb54e6fa2def76` stays available under the GPL-3.0 for good: the
  GPL's grant is irrevocable. That commit is the one the release 2.1.0 and the tag `gpl-final`
  were cut on, so 2.1.0 is the last release under the GPL-3.0 and `gpl-final` the last commit.
  It is named in `.github/gpl-boundary`. A CI job, `licenseHistory`, checks that every commit
  after it on the first-parent line of `main` carries the AGPL text.
- **What it asks of you.** Running EventSlide unmodified asks nothing more than the GPL did.
  If you modify it and let other people use your version over a network, AGPL section 13
  asks you to offer them its source. [docs/LICENSING-FAQ.md](docs/LICENSING-FAQ.md) answers
  this for someone who runs it unmodified, modifies it, or forks it.
- **Dependency licences are audited, and the bundle carries its notices** (#122). A test refuses
  any locked dependency whose licence is outside a permissive allow-list (MIT, MIT-0, ISC,
  BSD, 0BSD, Apache-2.0, BlueOak-1.0.0), unless a named exception with its reason covers it:
  sharp's libvips builds, and a few development tools. The build writes
  `third-party-licenses.txt` beside the bundle, with the licence files of the libraries the
  JavaScript contains, and `/about` links it.
- **The source offer** (#114). `GET /api/about`, a "Source code (AGPL-3.0)" link on the guest
  and host screens (translated into the interface language; the projected wall carries none),
  a `/about` page, and two settings, `SOURCE_CODE_URL` and `SOURCE_REF`. Left unset, the link
  points at the tag of the running version, `https://github.com/Irony42/EventSlide/tree/v3.0.0`
  for this release. That is the source of exactly your build only when you run an unmodified
  copy of the tagged release: anything else (a modified build, a fork, a commit no tag names)
  must set `SOURCE_CODE_URL`. No setting hides the link. The version is now read from
  `package.json` alone, so `/api/health`, `/api/about` and the backup manifest cannot
  disagree.

### BREAKING

Read these before you upgrade, and back up with the version you run now.

- **`.env` now reaches the container** (`env_file`, optional, which needs Docker Compose 2.24
  or later) (#109). Until now Compose used `.env` only to fill the `${VAR}` references in
  `compose.yaml`, so a setting that the file does not name under `environment:` (upload
  limits, rate limits, clip limits, and so on) never reached the container, even though
  `.env.example` told you to set it there. Every key in `.env` reaches it now, and a value
  that was silently ignored takes effect. A line copied from `.env.example` can do harm:
  `DATABASE_PATH=./data/eventslide.sqlite` and `MEDIA_ROOT=./media` override the image's
  `/data` paths and point the server away from your volume, and `PORT` is both the host port
  `compose.yaml` publishes (`${PORT:-4300}:4300`) and the port the server now listens on inside, so
  a `PORT=8080` that only meant "publish on 8080" leaves the mapping pointing at a port nothing
  listens on. Read your `.env` before you pull, and remove what you did not mean to apply.
- **New settings are checked at boot, and a value that does not fit stops it** (exit 78,
  naming the variable) (#105, #109, #114, #117, #118, #119, #120, #121, #123, #130, #145, #148, #159). If your
  environment or `.env` already sets one of these names for another purpose, change or remove
  it before you upgrade. An empty value counts as not set, except where a line below says it stops
  the boot.
  - `SUPPORT_URL`, `REPORT_URL`, `LEGAL_TERMS_URL`, `LEGAL_PRIVACY_URL` and
    `LEGAL_NOTICE_URL` take an `https` URL without credentials, or a path starting with one
    `/`.
  - `LEGAL_TERMS_VERSION` takes at most 32 characters of letters, digits, `.`, `_` and `-`,
    starting with a letter or a digit (such as `2027-01`).
  - `SOURCE_CODE_URL`, `DONATION_URL` and `BUDGET_URL` take an `https` URL without
    credentials.
  - `SOURCE_REF` takes a git tag, branch or commit; `OPERATOR_NAME`,
    `OPERATOR_CONTACT_EMAIL`, `SMTP_URL` and `MAIL_FROM` take the form `.env.example` shows;
    `EVENT_CREATION` takes `anyAccount` or `clientMembers`; `OPERATOR_RESET_LINKS` takes
    `mailOnly` or `copyLinkWithOwnerApproval` (case matters); `AUDIT_RETENTION_DAYS` takes a
    number from 365 to 3650.
  - `MFA_ENCRYPTION_KEY` takes the form `.env.example` shows; `REQUIRE_OPERATOR_2FA` takes
    `true`, `false`, `1` or `0`, and an empty value stops the boot instead of counting as not set.
  - The new limits take positive whole numbers, and an empty value stops the boot: `MIN_FREE_DISK_BYTES`,
    `MAX_CONCURRENT_UPLOAD_REQUESTS`, `MAX_QUEUED_CLIPS_PER_EVENT`, `MAX_STREAMS_PER_CLIENT`,
    `MAX_STREAMS_TOTAL`, `MAX_SUBSCRIBERS_PER_EVENT` and `RETENTION_CAP_NOTICE_DAYS`. Each has an upper
    bound except `MIN_FREE_DISK_BYTES`; the table in
    [docs/UPGRADING.md](docs/UPGRADING.md#upgrading-to-30) gives them. `SQLITE_SHUTDOWN_CHECKPOINT`
    takes `truncate`, `passive` or `none`.
  - The ceilings a new client starts with, all optional and all for a box that has clients
    (`SITE_ADMIN=on`): `NEW_CLIENT_MAX_EVENTS`, `NEW_CLIENT_MAX_EVENTS_PER_PERIOD`,
    `NEW_CLIENT_MAX_TOTAL_BYTES` and `NEW_CLIENT_MAX_EVENT_QUOTA_BYTES` take positive whole
    numbers, `NEW_CLIENT_MAX_RETENTION_DAYS` a whole number from 1 to 3650,
    `NEW_CLIENT_MAX_LIVE_DAYS` one from 1 to 365, and `NEW_CLIENT_CLIPS_ALLOWED` `true`, `false`,
    `1` or `0`.
  - These combinations are refused too: `SMTP_URL` without `MAIL_FROM`,
    `EVENT_CREATION=clientMembers` without `SITE_ADMIN=on`,
    `OPERATOR_RESET_LINKS=copyLinkWithOwnerApproval` without `SITE_ADMIN=on`,
    `OPERATOR_CONTACT_EMAIL` without `OPERATOR_NAME`,
    `LEGAL_TERMS_VERSION` without `LEGAL_TERMS_URL`, `REQUIRE_OPERATOR_2FA=true` without a valid
    `MFA_ENCRYPTION_KEY` or without `SITE_ADMIN=on`, an `MFA_ENCRYPTION_KEY` equal to
    `SESSION_SECRET` or `GUEST_TOKEN_SECRET`, any `NEW_CLIENT_*` setting without
    `SITE_ADMIN=on` (which is the default), any other name that starts with `NEW_CLIENT_`, and
    `NEW_CLIENT_MAX_EVENT_QUOTA_BYTES` above `MAX_EVENT_QUOTA_BYTES`.
- **A whole number above 9007199254740991 (2^53 - 1) is refused** (#52, #154), where it was
  rounded and accepted. In the environment that is one more boot refusal on a configuration
  that used to start: `MAX_EVENT_QUOTA_BYTES=99999999999999999999`, written to mean "no limit",
  booted before and now stops it (exit 78, naming the variable). Leave the variable empty for no
  ceiling. In a request, a quota or a link lifetime above that number is `400 request.invalid`
  instead of being stored as another number.
- **A plain-`http` `PUBLIC_URL` is refused in production whatever the case of its scheme**
  (#146). `PUBLIC_URL=HTTP://photos.example.com` used to boot and hand guests join links that
  the `Secure` session cookie is never sent over; it now stops the boot like
  `http://photos.example.com`. The `localhost` exemption is read from the host as well, and it
  is the host `localhost` and nothing that merely starts with it: `http://localhost.example.com`
  and `http://localhost6` are refused. There was no warning first, because keeping the old
  behaviour kept the hole.
- **`PUBLIC_URL` is judged and spelled as the URL it is** (#150). A value that ends in a space
  or a tab, that has a tab or a line break inside it, or that carries a user name or a password
  (`https://user:pw@photos.example.com`, `http://user:pw@localhost`), now stops the boot (exit 78,
  naming `PUBLIC_URL`; the message never repeats the value). What boots reaches join links, QR
  codes and mail in its canonical form: `HTTPS://Photos.Example.com:443/` becomes
  `https://photos.example.com`, a trailing slash is still dropped and a path prefix is kept,
  spelled as a browser would (`/my event` is `/my%20event`, its case is kept). There was no
  warning first, because the old behaviour put a stray character, or a password, into every link.
- **A `PUBLIC_URL` with a query string or a fragment is refused** (#158). Every link is made by
  appending a path to it, so `PUBLIC_URL=https://photos.example.com/?ref=x` used to boot and give
  every guest `https://photos.example.com/?ref=x/join/ABC123`: a QR code that opens the wrong page,
  with no error anywhere. A `?` or a `#` anywhere in the value, even a bare one
  (`https://photos.example.com/?`), now stops the boot (exit 78, naming `PUBLIC_URL`; the message
  never repeats the value). Remove it from the address; a `?` or `#` that belongs in a path prefix
  is written `%3F` or `%23` and boots. There was no warning first, because the old behaviour broke
  the join link of every guest.
- **An account that must change its password is stopped by the server** (#108), with
  `403 auth.passwordChangeRequired` on every `/api` route except `GET /api/auth/me`,
  `POST /api/auth/password` and `POST /api/auth/logout` (and the health and readiness
  probes, which take no account). Only the web app stopped it before, so a script that signed
  in as such an account and went straight to its work is refused until it has changed the
  password.
- **Changing a password ends the account's other sessions** (#125). `POST /api/auth/password`
  signs out every other session of the account and replaces the caller's own `es_session` and
  `es_csrf` cookies. A client that keeps the CSRF value it read at sign-in sends a stale
  `X-CSRF-Token` and gets `403 request.csrfMismatch`: read the cookie again.
- **Uploads can be refused for two new reasons** (#105). With less than 1 GB free
  (`MIN_FREE_DISK_BYTES`) on the database or media volume, or when the free space cannot be
  read, an upload gets `413 storage.boxFull`. With more than four uploads in flight at once
  (`MAX_CONCURRENT_UPLOAD_REQUESTS`), the next gets `429 upload.busy` and a `Retry-After`.
- **A video clip queue has a cap per event as well** (#109). `MAX_QUEUED_CLIPS_PER_EVENT`
  defaults to 20 whatever `MAX_QUEUED_CLIPS` is. If you raised `MAX_QUEUED_CLIPS` above 20,
  one event can no longer queue more than 20 clips: the next gets `429 clip.queueFull`
  while the box-wide limit is far off. Raise `MAX_QUEUED_CLIPS_PER_EVENT` to match.
- **Signing in is throttled per account** (#128). After five failed sign-ins for one address
  from one network, the next attempt gets `429 rate.limited` with a `Retry-After` that starts
  at one second, doubles with each further failure and stops at 15 minutes; the right
  password is refused during that wait too. No account is locked: the wait belongs to one
  network, and the owner of the address signs in from another with no wait. A browser that has
  signed in to the account before presents `es_device`, a signed cookie the sign-in sets
  (`HttpOnly`, `SameSite=Strict`, `Secure` behind TLS, `Path=/api/auth`, 90 days) and is counted on its own, so a
  stranger on the owner's network no longer holds them off (#131); the cookie grants nothing and
  skips no step. Beyond 100 failures an hour across every network, each attempt is held for two
  seconds and never refused. A script that retries a wrong password must back off.
- **A moderator is invited by a link, and the box no longer makes an account for them**
  (#139, #141). `POST /api/events/:slug/moderators` takes `{ "email" }` (and an optional
  `locale`) and answers `201 { "status": "invited", "expiresAt", "link"? }`. It no longer takes
  `temporaryPassword` or `displayName`: a client that sends either gets `400 request.invalid`. It no
  longer answers `created` or `userId`, which said whether the address was already on the box, and it
  creates no account and no role: the person opens the link (`GET /api/invitations/:token`,
  `POST /api/invitations/:token/accept`), chooses a name and a password, and the account exists from
  that moment. The link works once and lives seven days. With a mail relay (`SMTP_URL`) it is mailed
  and the answer has no `link`; with none, or when the relay refused the mail, `link` is in the answer for
  the host to pass on. An account may write at most 30 invitations an hour (`429 rate.limited`). A script
  that invited moderators must stop sending a password, read `link` when it is there, and give it to the
  person. An address that already has an account is never given a second one and is never attached by
  someone who only holds the link: that account signs in and accepts as itself.
- **The server runs on Express 5, and a path with a doubled slash no longer reaches a route**
  (#93). A request for `/api//health` or `/api//events/gala/wall` was handed to the router as
  `/health` or `/events/gala/wall`; it answers 404 now. A script or a probe that builds its
  address by joining a base ending in `/api/` to a path that starts with `/` breaks, and so does a
  reverse-proxy rule that rewrites a path into that shape. The other differences a client or a
  proxy can see are under "Behaviour changes to check before upgrading".

### Behaviour changes to check before upgrading

- **An oversized photo is refused once, as `photo.pixelBudgetExceeded`** (#239): the per-file rejection code in the `results` of `POST /api/events/:slug/photos` was `image.tooManyPixels`; both are 413 with the same wording, so a guest sees no change, but an API client matching the old code needs the new one. An oversized animated image now answers 400 `image.animated`.

- **New migrations run at the first boot**, with any earlier one your database has not seen:
  008 (clients, and `events.client_id` and `events.opened_at`), 009 (the audit log), 010
  (account tokens, and the `credentials_changed_at` and `email_verified_at` columns of
  `users`), 011 (an operator's second factor: `user_totp` and `user_recovery_codes`), 012
  (`account_tokens.client_id` and `client_role`, the client an invitation is for), 013
  (five indexes on the foreign keys that deleting a guest, a mission or an event follows, so
  that purging an event no longer reads every photograph of the box once per guest: 320 ms
  became 5 ms on a box of thirty events of a hundred guests and a thousand photographs, and the
  server answers nothing else while it runs; building them takes a moment on a large database)
  (#162) and 014 (eight indexes on the foreign keys that point at `users`, so that deleting an
  account, which the operator now does for an erasure request and the retention sweep does for a
  client whose engagement has ended, does not read the whole audit log once per account; they
  take a moment on a large database too) (#169).
  Migrations are not reversed, and 2.1.0 refuses a database that holds them
  ("downgrading is not supported"), so back up first.
- **A box that runs with `SITE_ADMIN=on` now has an operator API behind that switch** (#160,
  #164, #169). In 2.1.0 the namespace was mounted and answered nothing past its gate;
  `/api/site/*` now carries the routes of "Added" below, for the account whose site role is
  `operator`, which is the first account the box ever had (2.1.0 gave it the role). Every route that
  changes something asks that account to confirm itself again (`403 auth.stepUpRequired`).
  `/api/client/*` and `GET /api/me/limits` are mounted under the same switch, and the web app gains
  `/admin/site` for the operator (below). Off, which is the default, every one of those paths answers
  exactly as a path nobody wrote.
- **On a box with clients, an event reports the limits that bind it** (#153). `quotaBytes` is the
  quota that applies (a client's ceiling can lower it), `liveWindowEnd` is when the client's live
  window closes the event and is absent when there is none, and what the join answers as
  `allowClips` is the host's switch, the client's plan and the box's capability together. The
  first and the last used to show the event's own setting. A box with no client reads exactly as before.
- **What Express 5 changes that a client or a proxy can see** (#93; each was measured against
  the previous version on 265 requests):
  - A request body with `Content-Encoding: br` (brotli) is accepted; it was a 400. The 64 kB
    limit applies to the inflated body, as it already did for gzip and deflate.
  - A query key with brackets (`?cursor[a]=1`) is one flat key instead of a nested one. A route
    still refuses a key it does not know with `400 request.invalid`; only `details.fields` can
    differ, because the unknown key is now named at the root.
  - The files of the client app: a dot-directory inside the client folder (`/.well-known/x`) is
    no longer served and falls through to the app's shell; `/index.html/` and `/dir/file.txt/` no
    longer serve the file; `.js` is `text/javascript` (it was `application/javascript`) and
    `.webmanifest` carries `charset=utf-8`; an `OPTIONS` request on a page answers
    `Allow: GET, HEAD` as `text/plain` (it was `GET,HEAD` as `text/html`). A proxy rule that
    matches on one of these needs a second look.
  - If you maintain a fork: a route path written in Express 4's regular-expression spellings
    (`(`, `)`, `[`, `]`, `?`, `+`, `!` or a bare `*`) no longer compiles, and the client app's
    fallback is `/{*splat}`.
- **zod 4 words some refusals differently** (#52, #154). A boot refusal still names the variable
  and lists every problem at once, but an unknown word for a closed set (`SITE_ADMIN=ON`) is no
  longer followed by what was typed, and a number that is not one reads
  `expected number, received NaN`. A non-integer for a whole-number setting
  (`JOIN_CODE_LENGTH=6.5`) now stops the boot's cross-field checks, so another problem in the
  same file is named on the next boot and not in the same list. `details.fields` of a
  `400 request.invalid` names each path once. The text of an error is not promised
  ([docs/UPGRADING.md](docs/UPGRADING.md#what-a-version-number-promises)), but a log search for
  the old wording will miss.
- **The container's memory limit in `compose.yaml` goes from 1 GB to 2 GB** (#105), because
  up to four uploads are now decoded at once. `GET /api/ready` reports whether the disk margin is
  sufficient under `checks.disk` and never fails on it (the exact free bytes are in the log, #197).
- **A guest can no longer rename themself once the event is closed** (#196). `PATCH /api/events/:slug/guests/:guestId`
  (#190) answers `409 event.notAcceptingUploads` for a closed or archived event, the answer an upload gets: the
  name is printed on the wall of a closed event, unmoderated, so it could otherwise change under photographs the
  host had approved after the host had closed it. Reopening the event allows it again.
- **The host dashboard's `usedBytes` now counts the clip sources still waiting in the queue**
  as well as the photographs (#117), so it can read higher than before while clips are queued.
  It is the figure an upload is checked against.
- **A guest token for another event is answered `404 event.notFound`, no longer a `403` with the code `guest.wrongEvent`** (#194).
  The 403 told a guest of any event which slugs exist, drafts and archived events included, where the public
  wall answers `404` for all three. A client that branched on `guest.wrongEvent` now sees `event.notFound`;
  the reason is in the log, as a warning with the two event ids. The web app's outbox keeps a queued photo
  on that answer, as it did on the 403.
- **Three small answers changed** (#191). A moderator whose browser also holds a guest cookie (a host
  who scanned their own QR code) is now answered as a moderator by
  `DELETE /api/events/:slug/photos/:photoId`, where it was refused as a guest. A wall stream that is
  open when the host archives the event now ends at its next heartbeat and frees its slot, where it
  stayed open. `HttpDeps.guests` and `HttpDeps.guestTokens` no longer exist, which only matters to
  code that builds the server itself.
- **The server logs one line per request** (#104): the route pattern, never the raw URL,
  with status, duration and a request id. An unhandled error's stack trace is now logged in
  production too. On `SIGTERM` or `SIGINT`, `GET /api/ready` answers 503 at once and open
  event streams are told to reconnect in 2 seconds.
- **Every `429` carries a `Retry-After`, and `/api` is `no-store` by default** (#192). The per-client
  stream cap, a guest's reaction budget, invitations to one address and an operator's resets to one
  inbox answered `429` with no wait; they now say one (30 s, the budget's window, an hour, an hour)
  and repeat it as `details.retryAfterSeconds` in the body, as `upload.busy` now does (2 s). Every
  answer under `/api` is `Cache-Control: no-store` unless its route sets its own, which the host's
  event list, the event, its guests, its moderators (with their e-mail addresses) and its missions
  did not: a browser or a proxy can no longer store them, or revalidate them with `If-None-Match`.
  Media, `/api/about` and the event streams keep their own headers.
- **The access log writes each key once per line** (#192). A routed request's line carried
  its `service`, `version`, `requestId` and `route` keys twice, the first `route` being
  `(unmatched)`: a collector that kept the first duplicate read the wrong route for every request.
  `route` now sits after `duration`.
- **`GET /api/ready` no longer says how many bytes are free** (#197). It is unauthenticated, and the exact free
  space of the volume the albums live on let anyone watch an event fill the box. `checks.disk` is now
  `{ "sufficient": true }`, without `freeBytes`, in the 200 and the 503 alike; each probe writes the number to the
  log as `readiness: free disk space`, as a warning when the margin is too thin or could not be read. A
  monitor that read `freeBytes` from the body should read the log, or alert on `sufficient`.
- **`compose.yaml` pulls the image of the release and builds nothing** (#152). Up to 2.1.0,
  `docker compose up -d --build` built the image on your machine. `compose.yaml` of 3.0.0 names
  `ghcr.io/irony42/eventslide:3.0.0`, so `docker compose pull` fetches it, and a copy you modified
  now runs the published image, not your changes. `compose.build.yaml` builds the checkout
  (`docker compose -f compose.yaml -f compose.build.yaml up -d --build`, under the local name
  `eventslide:3.0.0`); give both files to every later command. The image does not exist until
  `v3.0.0` is tagged and the release workflow has finished, so before that `docker compose up` on a
  checkout of `main` ends in "manifest unknown".
  [docs/UPGRADING.md](docs/UPGRADING.md#building-the-image-yourself) says how.
- **`GET /api/events/:slug/photos/mine` carries a new field, `acceptingUploads`** (#229): the upload
  rule's own answer, `false` for a closed event. The change is additive; a client that rejects unknown
  fields should accept it.
- **A guest can no longer react to their own photograph** (#195):
  `POST /api/events/:slug/photos/:id/reactions` answers `403 reaction.ownPhoto` for a photograph the
  calling guest authored, where it took the reaction. A photograph still waiting is still
  `409 reaction.notPublished`, and the refusal comes before the duplicate check and the budget. A
  photograph the host took has no guest author and stays open, and withdrawing a reaction is never
  refused, so one given before the rule can still be taken back. The rule is about the guest the
  token names: a guest who clears their cookies is a new guest.
- **Three boot warnings, never refusals** (#109, #120): production with no `PUBLIC_URL`,
  production with a secure cookie and `TRUST_PROXY_HOPS=0`, and, in production, `MAIL_FROM` set
  without `SMTP_URL`. A fourth, in every environment, is for the deprecated setting below (#172).

### Deprecated

- **`GUEST_SELF_DELETE_GRACE_SECONDS`** is read by nothing and will be removed in 4.0.0 (#172).
  How long a guest may take a photo back is a setting of each event
  (`guestSelfDeleteGraceSeconds`, chosen by its host), and this variable never reached it: a box
  that set it saw no change. It is still validated, so a box that sets it boots as before, and
  3.0.0 logs a warning at boot that it does nothing. Remove it from your `.env`; `.env.example`
  no longer sets it.

### Added

- **A guest can react to their published photos** (#188) when the host has reactions on: five
  buttons under each photo in "my photos", one tap to react, a second to take it back, and the heart
  reaches the wall live. Reacting to the rest of the room comes with the guest feed.
- **A guest sees the photographs of the evening and reacts to other people's** (#195): a page,
  "Photos from the evening", at `/e/:slug/photos`, linked from the upload screen. It reads the wall's
  own public read (published photographs only, newest first, the wall's window of the newest 200),
  shows twelve at a time with "Show more photos", and, when the host has reactions on, puts the five reaction
  buttons under every photograph that is not the guest's own (see the refusal in `### Behaviour
changes to check before upgrading`). Every reaction still floats a heart on the projector. The
  reaction bar left the upload screen, which a list that grows all evening would push off the phone.
  A published photograph now appears on every guest's phone, which the wording of the privacy notice
  does not say in so many words; whether it should is a decision about the notice's revision, and
  nothing changed there.
- **A guest can rename themself, and a phone can check a join code before joining** (#190):
  `PATCH /api/events/:slug/guests/:guestId` changes the name a guest's photos are signed with, their
  own and nobody else's, and `GET /api/join/:code` says which event a code names, with the same
  answer and the same per-address budget as `POST /api/join`. A join code in a request path is now
  written to the log as `/api/join/:token`.
- **The pages for the account flows** (G2-10, #143). `/invite/:token` opens a mailed or copied
  invitation: it says what the link is for and when it ends, takes a name and a password, or accepts
  as the account that is already signed in, and says one sentence for every dead link. A person whose
  address already has an account is sent to sign in and brought back to the same link.
  `/password/forgot` and `/password/reset/:token` are the two halves of a forgotten password: the
  sign-in page links to the first only when `features.forgotPassword` is true. Every screen on
  `/admin/**` has an account menu with _Sign out_ (nothing in the app called `logout` before),
  _Sign out everywhere_ behind a confirmation, and _Change password_. The two pages that
  carry a token (`/invite/:token`, `/password/reset/:token`) are served with
  `Cache-Control: no-store`, `X-Robots-Tag: noindex` and no referrer, because the token is in their
  address; all the screens are in the five languages.
- **Password reset, and sign out everywhere** (#125). `POST /api/auth/password-reset/request`
  and `POST /api/auth/password-reset/confirm`, by a mailed link that lasts an hour (at most
  three mails per address per hour), and `POST /api/auth/sessions/revoke-others`, which ends
  every session of the account but the caller's. With no mail relay, the reset answers
  `404 feature.unavailable` and `GET /api/about` reports `features.forgotPassword: false`.
  Behind them: a credentials epoch on each account (`users.credentials_changed_at`), which a
  password change or reset, a sign out everywhere and disabling the account all raise, and
  single-use account tokens stored as their SHA-256 only (`account_tokens`).
- **Invitations by link** (#139, #141). A moderator is invited by a single-use link that lives
  seven days, mailed when the box has a relay and otherwise (or when the relay refused it) handed to the host. The account is made by
  the invitee, with a password they choose, when they accept it; an account that already uses the
  address signs in and accepts as itself. Writing an invitation to the same address and event replaces
  the earlier link, and one address is written to at most five times an hour. The address is marked
  verified only when the link came by mail. The operator invites into a client's account the same
  way (below).
- **Accepting an invitation can also accept the terms of use**, when the operator asks for it (#159). With
  `LEGAL_TERMS_URL` and `LEGAL_TERMS_VERSION` both set, the invitation page shows a required,
  unticked box with a link to the terms, `POST /api/invitations/:token/accept` takes
  `acceptTerms: true` and answers `400 terms.notAccepted` without it, and the acceptance writes the
  audit entry `account.termsAccepted` with the version, in the transaction that spends the link. A
  box that sets neither, or only the address, looks and behaves as before.
- **Mail, optional** (#120). A `Mailer` port, a `NullMailer` that sends nothing and is the
  default, and an SMTP adapter on `nodemailer` (a new dependency) switched on by `SMTP_URL`
  and `MAIL_FROM`. The password reset and the invitations are what send mail.
- **Operator identity and legal links** (#123). `OPERATOR_NAME`, `OPERATOR_CONTACT_EMAIL`,
  `LEGAL_TERMS_URL`, `LEGAL_PRIVACY_URL`, `LEGAL_NOTICE_URL`, `SUPPORT_URL` and `REPORT_URL`,
  all empty by default. When set they appear on `/about` and in the footers, the guest
  privacy notice names the operator, and guests get a link to report a content. A box that
  sets none of them looks as before.
- **Support links, optional** (#119). `DONATION_URL` and `BUDGET_URL`, empty by default: a
  link in the host footer and on `/about`, and a closable card on the page of a closed event.
- **Clients, ceilings and an audit log, for a box run for other people**, behind `SITE_ADMIN=on`
  (off by default). Clients as records, with nine ceilings (#113); events attached to a client, and
  `EVENT_CREATION=anyAccount|clientMembers` to say who may create one (#117); every ceiling
  enforced on every write path, a live window that closes an event, and a purge that is safe
  when a ceiling is unset (#121); an append-only audit log, with `AUDIT_RETENTION_DAYS`
  (default 1095, never below 365) (#118); a content-free overview of a box, shapes and
  sizes and never what guests made (#126); and the ceilings a new client starts with (#145),
  `NEW_CLIENT_*` (unset means no ceiling), applied when the operator provisions one and recorded
  in the audit log. `GET /api/auth/me` reports `canOperateSite`, whatever `SITE_ADMIN` says. The
  next entries are what reaches all this over HTTP.
- **The operator's API** (#160, #164, #169). With `SITE_ADMIN=on`, the account whose site role is
  `operator` manages the box's clients over `/api/site/*`; [docs/API.md](docs/API.md) §1 lists
  every route. It reads the clients (with what each uses), a client's events, the accounts, the audit
  log and the defaults a new client starts with: shapes and sizes, never an event's name, a
  photograph, a caption or a guest. It opens a client and invites its owner, renames it, changes its
  ceilings (a reason of one line is required and goes to the audit log, which the client's owner is
  not shown), suspends and resumes it, invites someone into its account, resets an account's
  password, ends an engagement (`offboard`), switches an account off or on, and deletes one for an
  erasure request. Every change asks for a confirmation of the person within the last five minutes
  (`403 auth.stepUpRequired`) and writes its audit line before it acts. Suspending a client touches
  nothing it holds: its guests, its wall and its gallery links answer as an event that does not
  exist, its members keep their reads and every write is `403 client.suspended`, and resuming it
  gives everything back (not a client that is being offboarded). Offboarding closes its live events,
  archives its drafts, suspends it and sets a purge date, 1 to 365 days away, that the operator
  chooses; the retention sweep that already runs then purges its albums and removes the accounts
  that were only its own. That is the sweep's work: with `RETENTION_SWEEP_INTERVAL_MINUTES=off` and
  `npm run purge` run by cron, the albums go, but neither the clients nor the audit log are finished
  or pruned. Deleting an account is refused (`409`) while it owns an event, wrote photographs or
  clips, reviewed photographs, or is the only owner of a client that still has other members or an
  event; an operator's account can be neither switched off nor deleted (`403 account.operatorProtected`).
- **The operator's console** (#181, #185). `/admin/site` presents that API to the person it is for: the
  clients (their standing, events, members and storage against their ceiling, and opening a client
  with the box's defaults pre-filled), one client (its usage, renaming, suspending and lifting, its
  nine ceilings with the required reason, an invitation into its account, its events as ids,
  statuses and sizes, and ending its engagement), the accounts (a password reset, by mail, or as a
  link where none could go; switching an account off, back on, or away for an erasure request) and
  the audit log. A change that meets `403 auth.stepUpRequired` opens one prompt for the
  password, and for the code or a recovery code where the account has an authenticator, then sends
  the same change again once. The routes exist only when `features.siteAdmin` is true and only for the
  account that `canOperateSite`: anybody else gets the not-found page and the server is not asked,
  and a session that has not passed a required second factor is sent to enrol or to sign in again.
  It draws shapes and sizes, never what a client or a guest made. In the five languages.
- **An operator cannot hand itself access to a client** (#148,
  [ADR 0009](docs/adr/0009-operator-cannot-grant-itself-access.md)). An operator's invitation into
  a client that already has an event, a member or another invitation waiting is written as waiting and opens nothing, by link or
  by mail, until one of that client's owners approves it
  (`POST /api/client/invitations/:invitationId/approve`). A password reset the operator starts is
  mailed to the account's own address and never shown to the operator; on a box with no mail relay
  it issues nothing (`409 reset.mailerRequired`), unless `OPERATOR_RESET_LINKS` says
  `copyLinkWithOwnerApproval`, which hands the operator the link once, after another owner of the
  account's client approved that very request
  (`POST /api/client/password-resets/:requestId/approve`, by the API only). `OPERATOR_RESET_LINKS` is
  `mailOnly` unless you set it, and the other word needs `SITE_ADMIN=on`. No operator action grants a
  role in an event, opens a session or impersonates an account.
- **A second factor for the operator** (#130). An account that operates the box can enrol a TOTP
  authenticator (RFC 6238, six digits every thirty seconds) and gets ten single-use recovery codes,
  shown once. It needs `MFA_ENCRYPTION_KEY`, the key the authenticator's secret is stored under
  (AES-256-GCM); with none, enrolment is not offered (`404 feature.unavailable`) and signing in is as
  it was. Once enrolled, a right password starts no session: `POST /api/auth/login` answers
  `{ "secondFactorRequired": true }` and `POST /api/auth/login/2fa` finishes the sign-in with a code or
  a recovery code (five minutes, five wrong codes), and a code is accepted once. `REQUIRE_OPERATOR_2FA=true`
  makes `/api/site/*` answer `403 auth.secondFactorRequired` to an operator whose session has not
  passed the factor; it needs the key and `SITE_ADMIN=on`. `POST /api/auth/step-up` confirms the person
  again for five minutes, which renewing the recovery codes, removing the factor and every change
  under `/api/site` ask for. **Lose `MFA_ENCRYPTION_KEY` and every enrolled operator can only sign in
  with a recovery code**: keep it apart from `SESSION_SECRET` and back it up with the database, somewhere
  else. The page is `/admin/security`, in the five languages.
- **The client's own space** (#153), only with `SITE_ADMIN=on`. A member reads their client's limits
  and how close each is (`GET /api/me/limits`: the nine ceilings, what is used, and a level per meter,
  `ok`, `warning` from 90 per cent or `reached`, decided by the server). An owner reads the audit log of
  their own client (`GET /api/client/audit`) and what waits for their approval
  (`GET /api/client/invitations`); a line of that log never carries an account, an address, a slug or
  a name. The web app gets a ceilings banner, a page at `/admin/client`, a screen that says an account
  is suspended (reading and export keep working), a three-step list on an empty dashboard and the live
  window on an event's page. Off, those routes answer as a path nobody wrote and the app has no
  `/admin/client`.
- **Settings whose default is today's behaviour**: `MAX_STREAMS_PER_CLIENT`,
  `MAX_STREAMS_TOTAL`, `MAX_SUBSCRIBERS_PER_EVENT` and `SQLITE_SHUTDOWN_CHECKPOINT` (#109);
  `RETENTION_CAP_NOTICE_DAYS`, which only matters to a box with clients (#121). A test now fails when
  the configuration module reads a key that `.env.example` does not document; its first run found
  `LOGIN_RATE_LIMIT_PER_MINUTE` and `REACTION_RATE_LIMIT_PER_MINUTE`.
- **A signed, scanned image of every release, from a pipeline that publishes only when asked**
  (#152): `ghcr.io/irony42/eventslide`, for `linux/amd64` and `linux/arm64`. `release.yml` runs only
  on a pushed `v*` tag or a manual run, never on a push, a pull request or a schedule, so merging
  publishes nothing; a manual run with `publish` unchecked is a rehearsal that pushes nothing. The tag
  has to be `vX.Y.Z` or `vX.Y.Z-rc.N`, equal to the version in `package.json`, and on `main`. A final
  tag gets `X.Y.Z`, `X.Y` and `X`, a release candidate only its own tag, and there is no `latest`. The
  image is built and checked (`scripts/verify-image.sh`), scanned (it fails on a critical
  vulnerability that has a fix), signed keyless with cosign by digest, with its SBOM attached as a
  signed attestation, and the GitHub release carries the digest, the SBOM and the list of Debian
  source packages. `image-scan.yml` re-scans the latest release every Monday and opens one issue per
  new critical finding that has a fix. The base image is pinned by digest in the `Dockerfile`.
  [docs/IMAGE-SOURCES.md](docs/IMAGE-SOURCES.md) says what the image carries, offers the source of
  its GPL and LGPL parts and shows how to check the signature; `docs/SECURITY.md` states a
  best-effort goal of seven days for a corrective release on a critical CVE in ffmpeg, libvips, Node
  or openssl, and no commitment. release-please is configured and off.

### Fixed

- **The host's album ZIP carries the video clips** (#173). It asked the media store for the original
  of every row, a clip has none, and every clip of the event was skipped with a warning: a host who
  exported and then purged lost them. A clip is archived as its transcode, an `.mp4`, numbered with
  the photographs, so the ZIP is as large as the clips it now holds.
- **An upload that loses a race to an identical one no longer deletes the winner's media** (#167).
  Two guests sending the same photograph at the same moment both missed the duplicate check, one
  insert won, and the other's cleanup deleted the files the winner's row names: the album kept a
  photograph with no file, a tile that is a 404 on the wall. The second upload is answered
  `duplicate`, with the first one's photograph, as is a guest at their photo limit who double-tapped.
- **A guest keeps the thumbnails of their own photos when a refresh fails, and a failure on a guest's screen is boxed** (#193).
  One moment of bad venue Wi-Fi replaced the list of "your uploads" with an empty one, taking away the proof that the
  photos had arrived; the list now stays, with the failure above it and a retry, and a photograph the guest has just
  deleted leaves it at once. The failures on the join page's welcome step, on the shared gallery and on that list are
  framed like the host's forms instead of a bare red line.
- **"N guests here" counts the guests who are still uploading** (#170). Presence was written when a
  guest joined and never again, so the host's console counted who had joined in the last five minutes.
  A guest's requests refresh it, at most every 30 seconds, and a write that fails is logged and never
  fails the request.
- **The photo of the night counts the photographs that are shown** (#175).
  `GET /api/events/:slug/top-photos` cut the ranking at `limit` and then dropped what is no longer
  on the wall, so a hidden or rejected favourite took a place and the panel could come back empty
  while a published photograph had a reaction. It walks the ranking until it has `limit` photographs
  on the wall.
- **An album download that is abandoned no longer leaves its sources open** (#144). A client that
  closed the tab in the middle of an `album.zip` left one open file per queued photograph, on the
  host's route and on a gallery link's. The next photograph is opened only when the one before has
  been written, and the host's listing is read in pages of 200, so a slow download no longer blocks
  the uploads of other events.
- **A link cut in the middle of an escape is a 400, not a 500** (#147).
  `/api/events/%E0%A4%A/wall` answered `500 server.unexpected` and logged a stack that, on a gallery,
  invitation or reset address, held the token. It answers `400 request.invalid`; a gallery address
  answers its usual `404 gallery.notAvailable` and the invitation API `404 invitation.notFound`.
- **A moderator who had to change their password was sent back to the form after saving it** (#168).
  The app kept the old answer; the host app also asks for the session and for `GET /api/about` once
  per page load instead of up to three and eight times.
- **The projected wall stops showing an album the server no longer serves** (#213). A wall that was
  already open kept cycling its photos after the host archived the event or the operator suspended the
  client, behind a small "connection lost" notice, because it took the server's `404` for a network drop.
  A lost live feed now makes the wall read once, and the answer `404 event.notFound` clears it to "this
  gallery is not on display"; a real network drop still keeps the photos and the notice. The wall of a draft,
  archived or suspended event no longer tells the host to check the venue's network, in the five languages,
  and it comes back by itself if the event is served again. A wall with no live feed re-reads every 30 seconds.
- **A newer error replaces a stale one** (#223). On the change-password, reset-password and accept-invitation
  forms, the server's verdict on one attempt ("too common") stayed on screen beside the browser's own sentence
  about the next ("the two passwords do not match"); on the operator's accounts page, two refused acts left two
  pinned refusals up. The newest finding is the only one shown.
- **Password prompts say "wrong password", not "wrong address or password"** (F02, #225). Changing the password,
  confirming oneself (step-up) and setting up the second factor have no address field, yet a refused password
  read like a sign-in refusal. The sign-in form keeps its deliberately neutral sentence.
- **The new-event button is disabled, with the reason, at the events ceiling** (F19, #227). The form used to
  stay usable at "3 of 3" and the refusal appeared under the template list, below the fold. When every
  client the host belongs to has reached its events limit (total or per period), the button is disabled and
  the sentence sits beside it.
- **A guest of a closed event is told so, instead of being offered the upload form** (F18, #229).
  The upload screen shows "this gallery no longer accepts photos" and no picker when it is `false`, and keeps
  the guest's own photos listed. Before, the form stayed and the refusal came after the send.
- **`/password/forgot` on a box with no mail relay says so** (F20, #230). The sign-in page already hid the link,
  but the address still served a form whose every answer was a refusal; it now shows "this server cannot
  send e-mail" once `/api/about` has said so, and the form is unchanged on a box that can.
- **A moderator is shown an event's settings read-only, with the reason** (F15, #231). The form was fully
  editable and every save answered "you do not have the rights for this action". The controls are now
  disabled under "only the event's owner can change its settings", in the five languages.
- **Every page names itself in the browser tab** (#163), in the five languages: three tabs of one
  event were all "EventSlide". The client space's loaders no longer say they are loading your
  events, and the gallery viewer no longer reads a caption twice to a screen reader.
- **The web app's files are cached for a year, as intended** (#224). The rule that marks a content-hashed
  file `immutable` looked for a name Vite never produces, so every script and stylesheet was
  revalidated at each page load; it now matches the names the build emits. `index.html`, the service
  worker and the manifest are still revalidated.
- **A sign-in, invitation or reset page puts the keyboard on its heading as it appears** (#204). The
  heading took the focus a tick after the screen was visible, so for that tick the form was usable with
  the focus on nothing, and a box focused in it lost the focus when the heading took it. The
  focus now moves in the commit that shows the screen.

### Security

- **A guest can no longer write without limit** (#187): editing a caption, deleting a photo,
  withdrawing a reaction, acknowledging the privacy notice and renaming oneself (#190) share one allowance per client and
  event, `GUEST_WRITE_RATE_LIMIT_PER_MINUTE` (default 300, at most 6000), and are answered `429`
  above it. Before, one guest could send these as fast as the network allowed.
- **Five wrong second-factor codes end a sign-in even when they arrive at the same moment** (#200).
  The count of wrong codes was a number in the session, and every request carries its own copy of
  the session, so ten codes sent together each counted as the first and none ended the sign-in. They
  are now counted as they are tried, in one place: the sixth to start, and every one after it, is
  refused unread as `401 auth.secondFactorExpired`, and the password is asked again. Typing one code
  at a time changes nothing. The count is kept in memory, like the sign-in limits: a restart of the
  box starts it again.
- **The production policy no longer admits inline styles** (#228): `style-src` is `'self'` alone, where it also
  allowed `'unsafe-inline'`, so a style injected into a page is refused. Nothing in the app used one; the
  development server keeps the looser value for Vite.
- **Every response asks the browser for cross-origin isolation** (#226): `Cross-Origin-Embedder-Policy:
require-corp` joins the opener and resource policies that were already sent. The app embeds nothing
  from another origin, so nothing changes on a page; a cross-origin image or frame added later would be refused.
- **A stolen session no longer survives a password change** (#125): the credentials epoch ends
  every session minted before it.
- **Guessing a password is slowed per account, without locking anyone out** (#128), and the
  password reset request is throttled the same way. A browser that has signed in before is counted
  on its own, so a stranger on the owner's network cannot hold them off (#131).
- **The operator is held to a second factor and to a guard** (#130, #148, #160): a code that cannot
  be replayed, a confirmation before every change, and no way for the operator to hand itself an
  account, a role or a link that was not approved by the people it concerns.
- **An account that is switched off, deleted or removed from an event loses its open moderation feed** (#169):
  the feed re-reads the account's role at every heartbeat and ends within one beat.
- **A credential in a link stays out of the log** (#147, #156, #157). A link cut in the middle of an
  escape wrote its token to the error log; the `path` of a log line now hides a gallery, invitation
  or reset token however the address is spelled (escaped letters, dot segments, doubled slashes).
- **A critical advisory leaves the production dependencies** (#93): `proxy-addr`
  (GHSA-jqcg-44mw-7w3h, IP spoofing through an IPv4-mapped IPv6 trust subnet), which Express 5 pulls at
  2.0.8. It was not reachable here, because `TRUST_PROXY_HOPS` is a hop count and never a subnet.
- **A security fix of `multer` leaves the production dependencies** (#214): 2.5.0, which parses every
  upload, lists GHSA-q7qp-rjg7-q26m as a security fix; 2.4.0 was the version before. It also accepts a
  form field of exactly `limits.fieldSize` bytes, which 2.4.0 refused.

### Documentation, tests and dependencies

- The upgrade policy for self-hosters, `docs/UPGRADING.md`, and the CHANGELOG conventions it
  relies on, held by tests (#127); ADR 0007 on the licence and the maintainer's own use (#111)
  and ADR 0009 on what an operator cannot grant itself (#148); the licensing FAQ and the 2.1.0
  entry (#124); this entry and "Upgrading to 3.0" (#129, completed in #186); the ports catalogue, which lists
  all 32 ports (#174); the endpoint recipe, rewritten from the real files, with the route counts of
  `docs/API.md` corrected (#240).
- The invitation e-mail folds the event or client name through the same single-line pipeline as every
  typed name (#234). Defence in depth: the names it receives were already cleaned by `EventName` and
  `ClientName`, so no change is visible.
- Tests that change nothing in the product: a flaky shared-gallery-link test (#149), the repository contract of keyset
  paging over photographs that share a timestamp (#161), the contract suites of the media store and
  the event bus (#165), the architecture lint's `process.env` ban in every spelling (#166), an end-to-end
  server that takes no configuration from the shell (#176), rules found by a mutation sweep (#177), one logger double (#178), shared fakes instead of local
  copies of the same doubles (#203), a guest repository fake that derives the photo count as SQLite
  does (#210), one cookie-jar client for the end-to-end fixtures (#209), and a name for each guard
  that a mutation sweep of the HTTP layer found nothing pinning (#233).
- Refactors and deletions with no change of behaviour: code nothing called (#155, #180), one guarded
  job and one repeater for the background sweeps (#171), shared helpers in the web app (#179), and
  `env.ts` split into the pieces of its schema (#182): the settings are declared in
  `src/infrastructure/config/` now.
- Refactors of the domain and application layers, with no change of behaviour: one
  `requireEventRole` for the authorisation prelude that twenty-one use cases copied (#183); the
  suspended-client write freeze, which `requireRole` applied by HTTP verb, asked by every host write
  use case instead, with the same `403 client.suspended` (#198); and the admission decision of an
  upload (#232), `allocateJoinCode` (#235), `compareIds` (#236) and what a client's ceilings make of
  an event's settings (#237), each written once.
- Refactors of the HTTP layer, with no change of behaviour: `renameEvent`, `listModerators` and
  `revokeModerator` built in the composition root (#199); an event's answer reads that event's
  counts and limits through `getEventView`, not the host's whole dashboard (#201); each vocabulary
  and bound of the schemas written once (#202); the invitation DTOs in `dto.ts`, so the wire-contract
  test reads them (#205); and one scope helper that answers a route mounted without its
  authorisation middleware (#238), whose only visible difference is that unreachable case, now one
  `500 server.unexpected`.
- Refactors of the infrastructure and the web app, with no change of behaviour: the session store
  and the migrator read time from a `Clock` (#206), the crypto primitives (#207) and the media object
  layout (#208) written once, a `Notice` primitive in place of seventeen hand-written glyph-and-
  sentence lines, with a few pixels of difference (#184), and one read hook in `lib` and one
  loading, failed and empty switch in the design system (#189).
- Dead code and stale documents in the web app, and the tests that keep them out (#211): three
  client methods and fourteen sentences of the copy table that nothing used, a test seam in
  production code, the focus ring drawn four times over and two unused design tokens; the
  design-system document and the UI recipe stop describing a `Grid` and a helper that do not
  exist. The address preview of the new-event form agrees with what the form sends when the
  address box holds only a space.
- Continuous integration: the end-to-end job is bounded and retries a hung browser download (#140),
  and `apt` waits for the runner's own lock (#142); an OWASP ZAP passive baseline scan of the running
  server, on demand, on a `v*` tag and every Wednesday, whose alerts `.zap/rules.tsv` judges, and which never
  files an issue (#212); and Dependabot watches the GitHub
  Actions and the base image of the `Dockerfile` as well (#152).
- Dependencies: Express 4.22 to 5.3 (#93, see `### BREAKING`), zod 3.25 to 4.6 (#52, #154), archiver 7
  to 8 (#94: it is ESM-only, so the server loads it with a dynamic import; the ZIPs are unchanged),
  vite 8.3.5 (#106, #136), ip-address 10.7.4 (#112, #151), the production group (#137:
  express-rate-limit 8.7.1, nodemailer 10.1.7, pino 10.4.0, react and react-dom 19.3.1, sharp 0.35.5)
  and the development group (#116, #138); then multer 2.5.0 (see `### Security`) and nodemailer 10.2.1
  (#214), typescript-eslint 8.72.0 (#216) and `@types/bcrypt` 6 (#219), and the actions the
  workflows use: docker/login-action 4.7.0 (#217), upload-artifact 7 (#218), checkout 7 (#220),
  setup-node 7 (#221) and cache 6 (#222).

## [2.1.0] - 2026-10-02

The last release under the GPL-3.0: everything merged to `main` after 2.0.0, from pull request
#10 to pull request #103, up to the commit `5c2607380ebb18045a14cae979bb54e6fa2def76`. The tag
`gpl-final` is on the same commit. The next release, 3.0.0, is licensed AGPL-3.0-only. This
entry is the [GitHub release](https://github.com/Irony42/EventSlide/releases/tag/v2.1.0) in
short. `package.json` at this tag still reads `2.0.0`, so a build of it reports `2.0.0`.

### Added

- **Guests**: an offline upload queue (#10) and an installable PWA (#11); short video clips,
  transcoded on the server (#18, #19); the app in the guest's own language (#25), and the
  whole interface translated into French, English, German, Spanish and Italian (#78); a
  privacy notice when a guest joins (#83).
- **The room**: four more wall layouts (#14); per-event theming (#27) and the "liquid glass"
  look (#63); photo missions, a prompt the host writes and a tag the guest taps (#77).
- **Hosts**: moderation from a phone (#13); an event that opens and closes on a schedule
  (#15); event templates (#28); a shared gallery link after the event (#84).
- **Running it**: fixes to the documented Docker install (#30), Docker backups (#90) and
  Node 24 (#67). `MAX_EVENT_QUOTA_BYTES` caps any event's quota (#98). `EVENT_SLUG_SUFFIX`,
  `ALLOW_CUSTOM_SLUGS` and `JOIN_CODE_LENGTH` (#103). An optional `SITE_ADMIN=off|on` switch
  for an operator namespace, `/api/site`, off by default; when `off`, every path under it
  answers exactly as a path nobody wrote (#95).

### Behaviour changes to check before upgrading

2.1.0 was cut before the upgrade policy: these are changes a major would have carried.

- **New migrations run at the first boot**: 002 to 007, on a database that holds only 001.
  Migrations are not reversed, and 2.0.0 refuses a database that holds them, so back up
  first.
- **`NODE_ENV` defaults to `production`**, and the server refuses to boot without real
  secrets. A disabled account loses access on its next request (#57).
- **A taken slug answers `409 event.slugUnavailable`** and no longer echoes the slug;
  `event.slugTaken` is gone (#103). An API client that matched the old code must change.
  Event creation is also limited to 20 per account per hour
  (`EVENT_CREATION_RATE_LIMIT_PER_HOUR`).

### Security

- ffmpeg and ffprobe no longer inherit the server's environment (#100): they get `PATH` and a
  pinned `LANG`, and on Windows the few system variables the OS needs, so a crafted media file
  that compromises a decoder finds no `SESSION_SECRET` or `GUEST_TOKEN_SECRET`.
- Dependency advisories closed (#47, #54).

### Documentation, tests and dependencies

- Documentation drift fixed against the code, and the empty `ssl/` directory removed (#101).
- A CI check on the assignment of migration ids (#97).
- Dependabot updates.

## [2.0.0] - 2026-09-12

The rework of 1.0 (#9, the `deuxpointzero` branch): TypeScript throughout, on a hexagonal
architecture enforced by lint, with Node, Express, SQLite and a React front end. Licence:
GPL-3.0. This entry is the
[GitHub release](https://github.com/Irony42/EventSlide/releases/tag/v2.0.0) in short.

- Guests join by scanning a QR code or typing a six-character code, with no account, no app
  and no email.
- Nothing reaches the screen until a host approves it in the moderation queue.
- The wall is made to be watched: full-bleed photos with a slow zoom, a mosaic layout, captions
  and the sender's name, and the join code in a corner. Uploads retry, and the wall keeps
  playing when the network drops.
- Location data and device identifiers are stripped from every photo on arrival.
- The album exports as one full-resolution ZIP, with an automatic purge when you choose.
- It installs with `docker compose up -d`, and the photos stay on your machine.
