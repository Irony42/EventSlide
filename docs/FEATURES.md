# What EventSlide does, in full

The long version of the [README](../README.md#what-it-does): every feature, by who it is for.

- **Guests join by scanning.** A QR code, a six-character code, a first name if they
  feel like it (40 characters at most, said under the field), or a link on the couple's wedding site. No account, no download, no email.
- **Table cards and a poster, ready to print.** From the event page, "Cartes et
  affiche" lays out A6 cards (four to a sheet), an A5 or an A4 poster with the QR code, the
  backup code and three lines of instructions, in the language of the evening, and prints it
  through the browser's own dialog. A design that has no photograph draws initials in its place: the
  couple's when the title joins two names (« Mariage de Camille & Sacha » gives C & S). Nothing is generated on the server.
- **A menu and photo challenges for the tables.** The "Table" tab of the same page prints the photo challenges
  (a sheet per table, or one card per challenge), the evening's menu (three to an A4 sheet) and a name card per
  guest, folded as a tent with the QR code and, if the host wishes, the guest's meal. The host writes the menu
  there (courses and dishes, or takes the dishes from the reply form) and may show it on the invitation; the name
  cards come from the replies (or from pasted names). "The full service" prints everything at once. Nothing is
  generated on the server, and a moderator prints the challenges and their cards only. The event's name is
  printed whole, shrunk to the room it has.
- **Guests answer "Serez-vous là ?" on the invitation.** The host chooses what is asked (a "peut-être",
  how many people and children, an allergy or a diet), sets a deadline and watches the answers arrive on the
  **Réponses** page: the figures, who comes, a table that folds into cards on a phone, a word from each guest. The
  host can add a reply received by phone, correct or delete one, close and reopen the replies, and download the
  spreadsheet. Replies update live, and a badge in the menu counts the ones not seen yet. A guest changes or erases
  their own reply from a private link, with no account; the diet is seen by the host alone, and everything is erased
  30 days after the event closes, or 60 days after the party (or after the last change of its date, if later), whichever
  comes first.
- **A co-organiser runs the event with its owner.** The owner invites someone as co-organiser (or promotes a moderator): they
  change the settings, the invitations, the replies and the album, invite moderators and read every member's e-mail address.
  They cannot delete the event, archive it, change how long photos are kept, change the join code or make other
  co-organisers. The owner can take the role back at any time. A moderator still only validates photos and drives the screen.
- **The next evening starts from the last.** On the dashboard card and on the event page, the owner's **Duplicate** link opens
  the new-event form with that evening chosen (or pick it under "More options", "Start from one of your events"). The copy is a new draft with
  its own address and join code and carries the look, the moderation and retention, the missions, the guestbook and voice
  settings, the disposable camera (not its reveal time), the welcome message, the logo, the venue photo, and the invitation's
  practical information and reply questions, and the menu (spec 52). It carries no photograph, guest, reply, share link, moderator or Telegram
  connection, and the dates are chosen again.
- **The box writes to the host, and to a guest only when the guest asked.** On a box with a mail relay, the owners and co-organisers of an event are told by e-mail what
  they would otherwise have to come and look at: the security changes of their account, the warning before the replies are
  erased, a reminder before the replies' deadline, the daily summary of the replies (ticked event by event), a notice when every
  place is taken, a finished archive, photo book or film, the end of an event with its figures, the wall about to close and an
  accepted invitation. Plain text, one link, figures and the host's own words only, never a guest's name, diet or message.
  Each family of follow-up mails can be switched off from **Security and e-mails**, the whole box with `HOST_MAIL_NOTICES=off`;
  the security mails of the account and the warning before the replies are erased cannot be switched off. See
  [OPERATING.md](OPERATING.md#mail-to-the-hosts).
- **A guest may ask for their link by e-mail (spec 45, off by default).** With `GUEST_MAILS=on` on a box that can send mail, the
  reply form offers an unticked box, "Recevoir mon lien et les nouvelles de la fête par e-mail", and an address field. Ticking
  it sends one e-mail with the link to the reply, at once. The guest sees where it goes with the address masked
  (`a***@domaine.fr`) and can change it or stop the mails from their own reply; every mail carries a "ne plus recevoir" link
  (and the one-click header mail clients read) that erases the address without any sign-in. **The host never sees an address**:
  the Réponses page shows an envelope on the replies that gave one and a count, and a switch to stop offering the box on
  that invitation. **A guest who lost the link** opens "Vous avez déjà répondu ? Recevoir mon lien" on the invitation page, types the
  address and is told, whatever the address, that an e-mail leaves if it was given with a reply; the mail holds one link per reply
  on that address (five at most) that works an hour and once, and opening it gives that device a new link to the reply (the old one stops).
  **A guest taken off the waiting list is told** (spec 45, PR 4): when the host promotes a reply that gave an address, the button says
  "Confirmer et prévenir par e-mail" and the guest gets one e-mail ("Une place s'est libérée : vous êtes attendu", the day, the hour,
  the venue's name and the link to the page). It is queued in the host's request and tried at once; what the day's budget refuses
  is replayed by the retention sweep (and `npm run purge`) for 72 hours and never after the start, in the invitation's waking
  hours, and the Réponses page says when it is waiting or could not leave. **The host is told too**, in the replies' mail family:
  "une place s'est libérée" (figures only: free places, replies waiting, how many fit; at most three mails **sent** per event, and only while
  one waiting reply fits: it fires whenever "a waiting reply now fits", a place freed by a guest or by the host's own action alike) and "première réponse" (once, to the owners who did not tick the daily summary, saying that it exists).
  **The guests are told when the invitation changes, and nudged when they said maybe** (spec 45, PR 5): when the host changes the day or
  the hour of the start (the instant **or** the hour shown, so 20:00 in Paris made 20:00 in Tokyo is told), the venue's name or the address, the guests who answered yes, maybe or on the
  waiting list and gave an address get one e-mail "L'invitation a changé" **two hours after the last correction** (three corrections
  make one mail; a change put back before it leaves sends nothing), in the invitation's waking hours. It gives the new day and hour and the
  new venue name (a name that holds a web address or a phone number is replaced by "le lieu a changé"; a venue or address taken away says it is no longer
  announced), and for the address only that it changed: **never a postal address in a mail**, and not even that line for a reply that cannot read
  the address on the page (kept for those who come: a waiting-list reply). A reply a guest changed after the change is not written to (it already saw it). At most one such mail a day
  and three per party (a round is counted when its first mail leaves, and a new save while it is half sent continues it: nobody is told
  twice); a fourth change only moves the page. A change not mailed by the start is dropped, whatever kept it waiting. A guest who said _maybe_ gets one
  e-mail three days before the reply deadline ("Pouvez-vous confirmer avant le ... ?"), once per reply, while the replies are open. Both go
  out in batches of ten through the retention sweep and `npm run purge`, behind the same gate as every guest mail. When the day's limit, a gap or the quiet hours
  kept a wanted mail from leaving in time, the Réponses page says how many until the party begins (a number only; it starts over when the
  day or the hour changes).
  **The eve of the party** (spec 45, PR 6): the guests who answered yes and gave an address get one e-mail "C'est demain" (or "C'est demain
  soir", for a party that starts at 17:00 or later, or in the small hours) the day before, between 10:00 and 21:00 where the party is; a
  party that starts before 06:00 counts for the evening before. It gives the title, the hour, the venue's name (left out when it holds a web
  address) and the link to the invitation, where the address, the programme and the link to join the wall are: **no postal address, no
  word of the host, nothing a guest typed**. Once per reply (a start moved by an hour owes no second mail), only while the party is on
  (not cancelled, taken down, nor for a suspended or closing client), **never when a change mail left in the last 24 hours** (the new
  hour has just been told, a change round only partly sent included), **waiting while a change of the same event is still to be told**
  (the change mail comes first, then the eve reads the new details), and last in the day's budget (the soonest party first). A reply
  moved to no, maybe or the waiting list since is not written to. At 21:00 the window closes: only the guests the day's limit held back
  **inside the window** (their mail was tried and refused) are counted in the Réponses page's number; a guest nobody tried to write to
  (mails switched on late, a box whose sweep was off, a reply given after the last pass, a change in the way) is settled without a
  count. A party at 00:30 is announced as "C'est demain soir" with the hour after midnight ("samedi 00:30" for the Friday's evening).
  **A date moved from A to B and back to A does not send a second eve mail** (one mail per reply and reference day: the key does not
  change when the date comes back).
  **Cancelling the party** (spec 45, PR 7): "Annuler la fête", under "Plus" in the invitation's link bar, closes the replies, puts the page in the
  `cancelled` state and writes one e-mail to every yes, maybe and waitlist reply that gave an address: "La fête du <jour> est annulée", the
  link to the page and the stop link, **no word of the host and nothing a guest typed**. The dialog says what the guests will see, that the page
  stays online and the replies close, and how many guests will be told. The page says "La fête est annulée" with the date and the venue's
  name: no address, no word, no way into the wall, no calendar; a guest can still read and erase their own reply. The mail goes through the
  queue like "place confirmée": tried at once, replayed by the sweep for a week (not bound by the start), and a budget that refuses it is only
  a delay; what could not leave in the week is counted in the Réponses page's number. "Rétablir" clears the state and writes "Finalement, la fête
  du <jour> a bien lieu" **only to the guests who got the cancellation** (never past the start, a week at most); the replies stay closed, the
  host reopens them if they want. A guest whose cancellation never left is told nothing, and the cancellation still waiting is settled; cancelling
  again settles a "back" still waiting. The deletion dialog says that deleting erases the addresses at once, without any e-mail, and leads to the
  cancellation first. Audit: `event.guestInviteCancelled`, `event.guestInviteRestored` (no content, no address).
  **The album by e-mail** (spec 45, PR 8): when the host makes the gallery link (the day-after card, or the share panel), a box says
  "Envoyer aussi le lien par e-mail aux N invités qui l'ont demandé" (absent when N is 0). Ticked, the link is written in the same request
  to the yes and maybe replies that gave an address (one mail per address): "Les photos de la soirée sont en ligne", the link,
  its closing day and, when a password protects it, that the host will give it. Nothing the host or a guest typed travels except the
  invitation's title and venue name through the usual one-line filter. It leaves by batches of ten against the guests' daily budget; **what the
  day refuses is not retried** (the link is kept nowhere in clear) and the panel keeps saying "N envoyés, M n'ont pas pu partir (limite
  d'envois du jour ou refus de la messagerie)", after a reload too: a new link, with the box ticked, reaches every guest again, including
  those who got the old one. The page follows the sending until the server says it is over; a new link made meanwhile is refused (409). A cancelled invitation, a box
  without the feature or an invitation switched off writes nobody. Audit: `event.albumMailed` (a number).
  The address is erased with the reply, and on request. See [SECURITY.md](SECURITY.md#32-the-mail-to-the-guests-spec-45-adr-0030).
- **By default, nothing reaches the screen without you.** In the **Moderation** setting,
  "Approve every photo" is the default: every upload waits in a moderation queue until you
  approve it. Two hundred people are watching that screen; that is not a setting to leave to
  chance. "Publish automatically" is a choice, with a warning, and the Birthday, Party and
  Disposable camera templates start on it. A refused photo stays on the box. Any moderator can
  delete a photo for good with the "Delete" button of the console's viewer or of the phone
  console, file included, after confirming ("Delete for good"): that is how the disk is freed
  after a round of test shots.
- **A mistake on the screen comes off in one touch.** "Remove from screen" lists the four most recently
  published photographs, on the event page and in the phone console; "Remove" takes one off
  every screen at once, and "Undo" puts it back for ten seconds. On a wall screen opened signed in as the
  owner, X removes the photograph on screen and Z undoes it. Before a disposable camera's reveal, the same list
  holds the photographs kept for the reveal ("Remove before the reveal").
- **The wall can be driven from a phone.** A moderator opens **Screen remote** (in the event
  menu, from the event card or from the phone console) while the event is live: "Pause all
  screens" holds the slide until "Resume all screens" (announcements still show); "Put a photo up
  front" puts one of the latest photographs of the wall on every screen for 15 s, 30 s, 1 min or
  10 min ("until I remove it"); "Hide the QR card" hides the join card for 10 minutes (it stays visible
  during a challenge); a running or counting-down announcement can be cut. The state is held by the server,
  so a second projector, or a screen that reconnects, agrees with the others, and the page says how many
  screens are open.
- **The wall is meant to be looked at.** One photo at a time, whole and with a slow
  zoom, or one of six other layouts; captions and the sender's name, a join code in the
  corner for whoever arrives late.
- **Your own words and logo.** The host writes a **Welcome message** (280 characters over at most four lines, not translated) and uploads an **Event logo**
  (PNG, JPEG or WebP, re-encoded; SVG is refused; a phone photograph is fine). They appear on the guests' join and upload pages, on
  the room's screen before the first photograph, on the invitation and in the centre of the printed QR code, never on the photographs.
- **A checklist to get ready, and a dress rehearsal.** The "Get ready" page of a draft event, **Prepare the evening**, is its owner's checklist: date and time, look, who sees the photos first, invitations, replies, cards and poster,
  dress rehearsal, moderators, in three groups (The essentials, Invite, The day itself). Lines are ticked
  from something the box saw; only a few (look, moderation, cards and poster, invitations) can be ticked by an explicit
  choice such as "Keep this one", "Keep this setting" or "No invitation"; it sends nothing to
  anybody, folds itself once the essentials are done, and is the event owner's alone. **Test my event** (the entry of the same name in the event menu, for a draft or live event) is the dress rehearsal: a
  real test photograph goes through the real path (a one-time QR code valid 20 minutes, moderation, the wall, which runs in
  preparation mode) and is then erased on every path, never counted, never in a book or an archive.
- **The box asks hosts how it went.** With `HOST_FEEDBACK=on` (off by default, and only with `SITE_ADMIN=on`), an event is finished when it received at
  least 10 photographs or clips from its guests and is closed or archived, or its last one is 4 hours old; for 60 days
  the owner sees a card, "So, how was the party?", with "Give my feedback", "Later" and "No thanks", and gets one mail, once
  per account; an account gives one feedback. The feedback is a rating of 1 to 5 hearts and up to 2,000 characters, private unless the host ticks the
  agreement to publish it on the site (possibly translated), with an optional first name and occasion. It can be withdrawn
  at any time and outlives the purge of the event it is about. The operator reads them under **Hosts’ feedback**, and can
  publish only those agreed to.
- **The operator can erase a client at once.** On a client's page, "Delete for good" removes its events with their photos, videos, messages,
  books and archives, the accounts that belonged only to it, and the client, after the operator types the client's name; the
  host is told by mail unless the operator unticks it. An event under a purge hold refuses the act.
- **Anyone can create an account, if the operator allows it.** With `SIGNUP` set, `/signup` takes an address and the name of a space, mails a link that confirms only when its button is pressed, and then either opens the account at once (`open`, the mode chosen for the hosted instance: the person chooses their name and password on that same page and arrives signed in, one mail in all) or waits for the operator's approval in the console (`review`). The answer is the same whether or not the address already has an account, a daily ceiling keeps a flood from costing disk, and the first owner of a new space gets one welcome mail. Off by default: a self-hosted box stays by invitation. See [OPERATING.md](OPERATING.md#self-service-signup).
- **A guest who liked the evening can open a wall of their own.** On a box that takes signups, the shared album, the invitation page and the guest feed end with one discreet line and a link to `/signup`. The host turns it off with one switch in the settings (on by default, **including for events created before it existed**); the projected wall, the upload page and the join screen never carry it. The operator sees on the signups page how many requests and opened accounts each kind of page brought, over 30 days and since the start (counters only, no personal data).
- **A Telegram group can send its photos.** An operator who sets a bot token lets a host connect a group to an event: what members post goes through the same moderation as a phone, with a badge "via Telegram" in the console, and `/oublier` erases a sender's contributions. Off unless a token is set; see [TELEGRAM.md](TELEGRAM.md).
- **It survives the venue.** Uploads retry, the wall keeps playing when the network
  drops, and it runs unattended for an eight-hour evening — true for a box running on
  site; a wall served by the hosted instance still depends on the venue's own internet
  connection.
- **Privacy is handled, not mentioned.** Location data and device identifiers are
  stripped from every photo on arrival — a guest's camera records the coordinates of
  wherever they are standing, and that is often somebody's home.
- **Guests are told what happens to their photos, before the first one.**
  Who sees it, whether you check it before the screen, how long it is kept and how to
  have it removed — written from your event's own settings, in the guest's language, so
  it cannot say something your configuration does not do. Read once per phone, and shown
  again if you change one of those settings mid-evening.
- **Guests can keep a photo from the feed.** Under each photograph of "Photos from the evening", a guest
  can save it on their phone, in the `display` rendition (2560 px, without location or camera), never the
  original: the share sheet on an iPhone or iPad (to reach Photos), an ordinary download elsewhere. The host's
  setting "Guests can save the photos of the evening" (on by default) governs it, and the notice the guests read
  says so. Nothing records who saved what; the event page's statistics only count "photos saved by guests". A
  copy already saved stays on the guest's phone.
- **The guests' feed is live.** "Photos from the evening" updates by itself: a photograph the host approves slides in at the
  top, and a guest who has scrolled down is not moved: a "N new photos" button appears, and a photograph the host
  removes turns into a quiet "Photo removed" box of the same height. Nothing shows before the reveal hour of a
  disposable-camera evening, and the "Refresh" button stays. The phone stops listening a minute after the tab is hidden,
  and falls back to a read every 30 seconds if the live channel is refused. See [ADR 0026](adr/0026-guest-feed-stream.md).
- **Your favourites, in one ZIP.** Star the best photos in the moderation console (or pre-select the
  most liked), then download just those from the event page.
- **A photo book as a PDF.** From the event page, in one of three styles (Classique, Magazine,
  Souvenir; the form opens on the one your wall's ambiance suggests): a cover, chapters by time of
  evening, the most liked photographs given the room, a contents page, quotes, the evening in
  figures and a closing page, in your language. Every photograph, or a selection of about 60, 120
  or 200 (the starred ones, at least one per photographer, then the most liked). First names and
  captions if you wish, and the words of your guest book. Your dedication, your own pages of text and
  your closing words keep their line breaks. A **printer version** (two more files:
  interior and cover, with bleed) goes to an online printer. It is kept for a week; removing a
  photograph or a printed message afterwards retires it. The book prints the Latin,
  Cyrillic and Greek alphabets. Emoji and other writing systems (Arabic, Hebrew or Chinese, for
  example) are left out rather than drawn as boxes, and the editor's list of points to check says
  so for first names, captions and guest book messages. It names each of your own texts in that
  case too (titles, dedication, added pages, closing words, back cover, mission prompts, programme
  moments). The thanks page counts the guests it cannot name as "other guests".
- **The album is yours afterwards.** One ZIP, full resolution, and an automatic purge
  when you choose one.
- **And your guests', with one link.** The morning after, make a shared gallery link on
  the event page and send it to everybody: the photographs that were on the wall, in full
  resolution and without their location data, to download one by one or as a ZIP. It
  expires when you say (a month unless you choose otherwise), it can ask for a password,
  and you can switch it off at any moment — from then on it opens nothing. The day after, the
  event page offers it itself: once the evening is closed or archived, with at least one
  published photograph and no open link, a card makes the link in one click (thirty days, no
  password) and hands you a message to copy or share, in your own language, with the address
  and the closing day in it. "Plus tard" hides it for the tab, "Non merci" for good on that
  device. The mail after the party adds one line pointing at it while no link is open.

And the parts that only show up on the night:

- **Photo missions give guests something to do.** You write a short list of prompts (twelve at most) — "a
  selfie with the couple", "the worst dance move", "someone crying" — or start from eight ready-made ideas for the
  occasion (wedding, birthday, family celebration, year-end festivities, friends, company), written in the event's
  language and added with one click or six at a time, and guests see them
  as a checklist. It changes the question in their head from "should I bother uploading
  this" to "which one is left". Each mission is answered "By each guest" or "Once for the event" (the first
  approved photo ticks it for everybody). On the wall, the invitation card of six layouts carries the mission of
  the moment ("Mission 2 of 5", turning every 8 s when there are several), and every sixth change of photograph
  one prompt takes the whole screen for 8 s with the join code.
- **A timed photo challenge.** In **Timed challenge**, type up to 60 characters (or take one of the ideas, or one of
  your missions), choose a duration from 15 seconds to 30 minutes and "Start as a challenge" once the event is
  open: a banner with the countdown appears on the wall and on every guest's phone, a guest ticks "I’m taking
  part in the challenge" when sending, and the console counts the answering photographs. "Stop" ends it early;
  a photograph sent up to a minute late, on a poor connection, still counts.
- **Announcements on the wall.** In **Announcements**, write one sentence of up to 80 characters for the whole
  room and schedule it (up to 60 days ahead, 50 per event) or "Launch now". A **Full screen** one shows a card in the
  middle of the screen for 10 to 120 seconds, after an optional countdown band; a **Discreet** one stays as a small
  pill over the photographs for 5 to 30 minutes. The text is the host's own and is never translated. A running
  photo challenge's banner takes precedence over the band. Once an event is archived, its Missions, Announcements and
  Moderators pages show what there is and offer no change; an access or a waiting invitation can still be withdrawn, and a member's role
  changed. The Announcements page of a closed event is read-only in the same way, until the event is reopened.
- **A disposable camera, if you want one.** Turn on "Disposable camera" (or start from its template) and the
  guests photograph without seeing the result: the pictures stay hidden from the other guests and from the room until
  an hour you choose, or until you press "Reveal now". You still see everything as it arrives, so you can
  remove a picture before anyone else has. Each guest has a number of poses, shown on their phone (27 in the template),
  their own photographs wait in black and white until the reveal, and the waiting wall says the hour and how many
  pictures are being developed. The screens can wear a film look (sepia, a little contrast). It is a filter on the
  display only: your originals, the ZIP and every download stay exactly as the guests sent them, and the shared gallery
  says so. On a projector that cannot afford it, the wall gives up the slow zoom before anything else; the look itself
  costs nothing once the zoom is off.
- **A voice message in the guestbook.** A guest records up to a minute on their phone, listens to it, and
  sends it, with a line of text if they like. Only you and the people you invite can hear it: it is never
  on the wall and never in the shared gallery, and the wedding template turns it on. You can keep the
  messages secret until the end of the evening (or a time you choose) and open them early with one
  deliberate button. They come back in the album's ZIP, with their length and their caption in
  `guestbook.txt`. Nothing is transcribed. A phone with no signal keeps the recording and sends it once
  the page is open on a network again. It needs an https address, and a browser that has a microphone for
  a web page (Safari or Chrome, not the browser inside a messaging app).
- **Short video clips too**, not only photographs. Fifteen seconds by default (`MAX_CLIP_SECONDS`), transcoded on the
  box, played on the wall without sound — because a room already has music. The still picture of a phone's HDR video is
  converted to standard colours, so it does not come out grey.
- **Moderate from your phone.** One photograph at a time, swipe right to publish, left
  to refuse. The person deciding is usually standing up with a drink, not sitting at a
  laptop.
- **The upload survives the venue Wi-Fi.** A photo picked with no signal is queued on
  the phone and sent when there is some, even if the guest has closed the page —
  EventSlide installs as an app if they let it, and keeps working when the network does
  not.
- **It speaks everybody's language, not only the guest's.** French, English, Spanish,
  German, Italian, Dutch and Brazilian Portuguese, across the whole interface: the guest's phone, the moderation
  console, the admin pages and the projected wall. International weddings are the normal
  case, and so is a moderator who is not the person who installed the box.

  A guest and a host each pick their own from a control in the header, and it is
  remembered. The wall is the exception and it is the interesting one: there is nobody in
  front of a projector to ask, so its language is a setting on the **event**, chosen by
  whoever created it and defaulted to the language they were reading at the time.

  What is never translated is what people write. An event's name, a caption, a guest's
  display name and a mission prompt are shown exactly as typed — so a German wall over a
  French wedding prints German labels above French prompts, which is the right way round.
  A native reader has not yet gone over the German, Spanish and Italian copy on the host
  and wall surfaces; the French is hand-written and is the source the rest is translated
  from.

- **It looks like the evening it is running.** Each event wears an ambiance: the
  product's own violet by default, or one of twelve designed worlds — Guinguette, Riviera,
  Golden fields, Bivouac, Cabaret, Wedding in red and white, Love letter, Spellbound and the
  four festive ones below — each with its own surfaces, inks, display face and background. A venue photograph of your own
  can replace that background. On top of the ambiance the host picks an accent colour, a
  font pairing and a frame style; the wall takes all three (the frame in the layouts that
  draw one), and the guests' phones the colour. The colour is checked against the
  accessibility contract server-side — the text on it must read at ten metres, and in a
  designed ambiance it must not pass for the colours that mean success, warning or error
  — and one that fails is refused rather than rendered. The four festive ambiances (Veillée, Flocons,
  Minuit, Champagne) also move on the projected wall: stars, bubbles, fairy lights or snow behind the photographs,
  a burst when new photographs arrive, a gold shine on the event name; all of it stops under reduced motion,
  on a machine too slow for it, and while the slideshow is frozen. At local midnight on 31/12 (New Year
  ambiances) or on Christmas Eve (Christmas ones) the wall counts down and wishes the room « Bonne année » or
  « Joyeux Noël »; opening the wall with `?moment=essai` rehearses it. The nine other ambiances (EventSlide, Guinguette, Riviera, Champs d'or, Bivouac, Cabaret, Noces, Billet doux, Sortilège) move on the wall as well, each with its own decor and arrival burst, and on a guest's phone a lighter decor (behind the join page and the upload page, a small burst once a photograph is sent); where an animated garland replaces a static one, only the animated one shows. Every ambiance with a "moment" plays it: Sortilège at midnight on 31/10 (the clock, then « Joyeux Halloween »), Billet doux at midnight on 14/02 (the envelope opens), and, launched from the wall remote by a button, « Tournée générale » (Guinguette), « Santé ! » (Riviera), « Vive les mariés » (Noces), « Lever de rideau » (Cabaret) and « Le feu s'avive » (Bivouac). One switch, « Moment spécial », under the ambiance on the Appearance page (on by default) turns the moment off for the event; "Voir un essai" rehearses it on the wall.
- **Or one you make yourself.** The Custom ambiance lets the host choose a light or dark
  ground, its tint, the accent and the faces, on a simulation page that shows the
  guest's phone and the wall live before anything is saved. Every combination it offers
  is proven legible in advance, so there is no way to make a wall nobody can read.
- **The wall looks after its own projector.** If the machine driving it cannot hold its
  frame rate, it gives up the slow zoom before the crossfade, rather than stuttering
  through an eight-hour evening.
