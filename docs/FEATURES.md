# What EventSlide does, in full

The long version of the [README](../README.md#what-it-does): every feature, by who it is for.

- **Guests join by scanning.** A QR code, a six-character code, a first name if they
  feel like it. No account, no download, no email.
- **Table cards and a poster, ready to print.** From the event page, "Cartes de table et
  affiche" lays out A6 cards (four to a sheet), an A5 or an A4 poster with the QR code, the
  backup code and three lines of instructions, in the language of the evening, and prints it
  through the browser's own dialog. Nothing is generated on the server.
- **Guests answer "Serez-vous là ?" on the invitation.** The host chooses what is asked (a "peut-être",
  how many people and children, an allergy or a diet), sets a deadline and watches the answers arrive on the
  **Réponses** page: the figures, who comes, a table that folds into cards on a phone, a word from each guest. The
  host can add a reply received by phone, correct or delete one, close and reopen the replies, and download the
  spreadsheet. Replies update live, and a badge in the menu counts the ones not seen yet. A guest changes or erases
  their own reply from a private link, with no account; the diet is seen by the host alone, and everything is erased
  within two months of the party.
- **The box writes to the host, never to a guest.** On a box with a mail relay, the owners of an event are told by e-mail what
  they would otherwise have to come and look at: the security changes of their account, the warning before the replies are
  erased, a reminder before the replies' deadline, the daily summary of the replies (ticked event by event), a notice when every
  place is taken, a finished archive, photo book or film, the end of an event with its figures, the wall about to close and an
  accepted invitation. Plain text, one link, figures and the host's own words only, never a guest's name, diet or message.
  Each family of follow-up mails can be switched off from **Sécurité et e-mails**, the whole box with `HOST_MAIL_NOTICES=off`;
  the security mails of the account and the warning before the replies are erased cannot be switched off. See
  [OPERATING.md](OPERATING.md#mail-to-the-hosts).
- **Nothing reaches the screen without you.** Every photo waits in a moderation queue
  until you approve it. Two hundred people are watching that screen; that is not a
  setting to leave to chance. A refused photo stays on the box. Any moderator can delete a
  photo for good from the console's viewer, file included, after confirming: that is how the
  disk is freed after a round of test shots.
- **The wall is meant to be looked at.** One photo at a time, whole and with a slow
  zoom, or one of six other layouts; captions and the sender's name, a join code in the
  corner for whoever arrives late.
- **Anyone can create an account, if the operator allows it.** With `SIGNUP` set, `/signup` takes an address and the name of a space, mails a link that confirms only when its button is pressed, and then either opens the account at once (`open`, the mode chosen for the hosted instance: the person chooses their name and password on that same page and arrives signed in, one mail in all) or waits for the operator's approval in the console (`review`). The answer is the same whether or not the address already has an account, a daily ceiling keeps a flood from costing disk, and the first owner of a new space gets one welcome mail. Off by default: a self-hosted box stays by invitation. See [OPERATING.md](OPERATING.md#self-service-signup).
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
- **Your favourites, in one ZIP.** Star the best photos in the moderation console (or pre-select the
  most liked), then download just those from the event page.
- **A photo book as a PDF.** From the event page, in one of three styles (Classique, Magazine,
  Souvenir; the form opens on the one your wall's ambiance suggests): a cover, chapters by time of
  evening, the most liked photographs given the room, a contents page, quotes, the evening in
  figures and a closing page, in your language. Every photograph, or a selection of about 60, 120
  or 200 (the starred ones, at least one per photographer, then the most liked). First names and
  captions if you wish, and the words of your guest book. A **printer version** (two more files:
  interior and cover, with bleed) goes to an online printer. It is kept for a week; removing a
  photograph or a printed message afterwards retires it. Non-Latin names are embedded, but not
  right-to-left scripts or emojis, which are left out rather than drawn as boxes.
- **The album is yours afterwards.** One ZIP, full resolution, and an automatic purge
  when you choose one.
- **And your guests', with one link.** The morning after, make a shared gallery link on
  the event page and send it to everybody: the photographs that were on the wall, in full
  resolution and without their location data, to download one by one or as a ZIP. It
  expires when you say (a month unless you choose otherwise), it can ask for a password,
  and you can switch it off at any moment — from then on it opens nothing.

And the parts that only show up on the night:

- **Photo missions give guests something to do.** You write a short list of prompts — "a
  selfie with the couple", "the worst dance move", "someone crying" — and guests see them
  as a checklist. It changes the question in their head from "should I bother uploading
  this" to "which one is left".
- **A disposable camera, if you want one.** Turn on "Appareil jetable" (or start from its template) and the
  guests photograph without seeing the result: the pictures stay hidden from the other guests and from the room until
  an hour you choose, or until you press "Révéler maintenant". You still see everything as it arrives, so you can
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
- **Short video clips too**, not only photographs. Fifteen seconds, transcoded on the
  box, played on the wall without sound — because a room already has music.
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
  product's own violet by default, or one of six designed worlds — Guinguette, Riviera,
  Golden fields, Bivouac, Cabaret and Wedding, in red and white — each with its own
  surfaces, inks, display face and background photograph. A venue photograph of your own
  can replace that background. On top of the ambiance the host picks an accent colour, a
  font pairing and a frame style; the wall takes all three (the frame in the layouts that
  draw one), and the guests' phones the colour. The colour is checked against the
  accessibility contract server-side — the text on it must read at ten metres, and in a
  designed ambiance it must not pass for the colours that mean success, warning or error
  — and one that fails is refused rather than rendered.
- **Or one you make yourself.** The Custom ambiance lets the host choose a light or dark
  ground, its tint, the accent and the faces, on a simulation page that shows the
  guest's phone and the wall live before anything is saved. Every combination it offers
  is proven legible in advance, so there is no way to make a wall nobody can read.
- **The wall looks after its own projector.** If the machine driving it cannot hold its
  frame rate, it gives up the slow zoom before the crossfade, rather than stuttering
  through an eight-hour evening.
