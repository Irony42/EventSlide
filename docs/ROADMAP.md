# Roadmap — making EventSlide the tool people actually reach for

What 2.0 ships, what should come next, and what will deliberately never be built.

Written from one question: **at a real event, what stops a photo getting from a guest's
phone onto the wall — and what makes the room look up?** Everything below is judged
against that, not against a feature checklist.

Each item carries an honest **effort** (S ≤ 2 days, M ≤ 1 week, L ≤ 3 weeks, XL beyond)
and the **risk** that makes it harder than it looks.

> **Audited against the code.** This document was written before most of the
> implementation landed, so an end-to-end pass checked every "already exists" claim and
> every item listed as future.
>
> What has since been built moves to **[§9, Done](#9-done)**, in full rather than
> summarised — a roadmap that silently drops what got built teaches nobody anything, and
> the reasoning that justified an item is the part worth re-reading when the next one
> looks similar. The numbering never changes: an item keeps the number it was argued
> under, so §9.1 is still "1.1" in every commit message and review that referred to it,
> and the gaps left in §§1–3 are the point rather than an oversight.
>
> Later items stopped moving. Once an item's section carried a retrospective written
> against the argument it shipped under, moving it would have split the two, so it stays
> where it was argued with a **Shipped in #N** line at its top, and each category's
> opening line lists which of its items are built. **An item under §§1–6, §10 or §11
> without that line is unbuilt** — with one exception, left in place deliberately.
> **Work that was specified and built without ever being an item here** is listed in [§12](#12-built-from-specifications-with-no-item-above), by specification number, with its pull requests. §12 is all built.
>
> **"Docker image and one-file compose" in [§6](#6-operations) is largely built**, and its
> note said otherwise for several releases. It stays in §6 rather than moving to §9
> because the part of it that matters to an operator is not finished: see the paragraphs
> under that table.

---

## 0. What 2.0 already fixes

Not roadmap, but the baseline the rest builds on.

|                | 1.0                                                                                                                                                                    | 2.0                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Guest access   | A link with the event name in a query parameter — which the QR page and the upload page spelled differently, so **every guest silently uploaded to the default event** | `/join/:code`, resolved server-side, with a typo-tolerant code |
| Guest identity | None. The upload endpoint was public and any string created a directory                                                                                                | An event-scoped signed device token                            |
| Moderation     | Accept/reject by clicking a `div`                                                                                                                                      | A keyboard-driven console with bulk actions and undo           |
| Orientation    | Mobile portraits projected sideways                                                                                                                                    | EXIF rotation baked in on ingest                               |
| Privacy        | GPS coordinates of the venue stored and shipped in the ZIP                                                                                                             | All metadata stripped on ingest                                |
| Abuse          | No rate limit, no quota, MIME type trusted from the client                                                                                                             | Per-IP limits, per-event byte quota, magic-byte identification |
| Sessions       | In-memory, lost on restart                                                                                                                                             | SQLite-backed, regenerated on login                            |
| Tests          | Zero, with a CI job that passed anyway                                                                                                                                 | Six rings, gates at 100% on the domain                         |

---

## 1. Guest friction — the highest-leverage work there is

If a guest gives up, nothing else in this document matters. At a wedding the median
guest spends **under a minute** in the app, once, on a phone with two bars of a
saturated access point.

_Shipped and moved to §9: [1.1](#91-offline-upload-queue), [1.2](#92-installable-pwa), [1.4](#97-short-video-clips). Considered and declined: [1.6](#96-spoken-captions--considered-and-declined). **[1.5](#15-ui-languages-p2-effort-s-risk-low) is shipped and stayed in place.**_

### 1.3 Camera-first capture (P1, effort M, risk: low)

> **Not built as argued; the tap count was cut another way.** There is no in-app viewfinder, shutter button or strip of the last three shots. The guest picker (`web/src/features/guest-upload/components/PhotoPicker.tsx`) has two controls: one opens the gallery, the other is an `<input type="file" capture="environment">` that opens the phone's own camera without leaving the page. On a disposable-camera evening ([2.12](#212-disposable-camera-p2-effort-l-risk-medium)) there is one button and it opens the camera. A browser that ignores `capture` opens the picker instead.

A dedicated capture screen: viewfinder, one big shutter button, the last three shots as
thumbnails, "send" always visible. Today the flow is a system file picker, which on
Android means three taps through a gallery app.

The measure of success is taps from opening the app to a photo being sent: **five today,
two after this**.

### 1.5 UI languages (P2, effort S, risk: low)

> **Shipped in two halves**: the guest surface in [#25](https://github.com/Irony42/EventSlide/pull/25), the host and room surfaces after it in [#78](https://github.com/Irony42/EventSlide/pull/78). Dutch and Brazilian Portuguese were added as a sixth and seventh table in [#650](https://github.com/Irony42/EventSlide/pull/650) (migration 048); the interface is now carried by seven tables, and the paragraphs below were written when there were five. Kept here rather than moved to §9: the retrospective below is written against the item it argued, and the numbering never changes.

`web/src/lib/i18n/` is already a single French table with a code-to-message map. English,
Spanish, German and Italian are a mechanical addition, chosen from `Accept-Language` with
a manual override. International weddings are common and a guest who cannot read the
upload button does not upload.

#### The second half — everything that is not the guest

The first half shipped the guest surface and argued, at length, that the rest should stay
French: the admin console "has exactly one reader, and they are the person who installed
the box". Two of that argument's three premises were false.

**The host is not the person who installed the box.** A moderator is invited by e-mail
address (until 3.0, and handed a temporary password the host read out loud — there was no
mail service in this product; now by a link, §10.3) — so they are a sibling, a colleague, somebody given a phone at 21:00.
Nothing about them implies they read French, and the console they are handed is the one
screen where being wrong puts a photograph in front of two hundred people. **The room is
not the host either**: "Rejoignez la galerie" is projected, and the mission panel rendered
"1 invité" beside prompts a host had written in English. The third premise — that four more
tables cost something to keep honest — is a cost the compiler pays; what four more tables
actually cost is the translation, once, per string.

So every section of `fr.ts` is carried by all five tables, and the interesting question
stops being _whether_ and becomes **whose language each surface is in**. Three surfaces,
two answers:

- **The guest's phone and the host's console** take the reader's own preference — one
  `localStorage` key, `navigator.languages` behind it, French behind that, one picker in
  both layouts' headers. An attribute on the _account_ was rejected: a moderator on a
  borrowed phone would write their language onto somebody else's device, and an owner who
  lends their laptop for an hour would have to sign out to change it. A language is a
  property of the reading, not of the person.
- **The projected wall** takes the **event's** `wallLanguage`, a new setting beside the
  accent hue and the frame style. It is the one surface with nobody in front of it to ask:
  a projector's `navigator.languages` is the language of whichever machine the venue had
  in a cupboard, and a guest's stored preference belongs to one phone out of two hundred.
  Defaulted once, at creation, to the language of whoever created the event — a **snapshot**,
  not a subscription, because a host who later switches their own browser has not asked for
  a projector in a room to change.

The deliberate contrast is `?layout=`. A layout belongs to the _screen_ — two projectors in
one room may legitimately show a mosaic and a spotlight — so it is a query parameter. A
language must not differ between them, so it is a property of the event and there is no
`?lang=`.

**What is never translated is what people write.** An event's name, a caption, a guest's
display name and a mission prompt are content: they are shown exactly as typed, so a
German wall over a French wedding prints German labels above French prompts, which is the
right way round. `web/src/lib/i18n/content.test.ts` enforces it by reading `fr.ts`'s own
parameter types rather than keeping a list, so a new content-carrying phrase is covered the
moment it is declared.

The bundle item this left open is closed: the guest's first load carries French only, and each of
the other six languages is its own chunk (59 to 66 kB gzipped each), fetched before the first paint
of the reader's language, or when they pick it. The guest's eager JavaScript went from 581 kB to
234 kB gzipped (1 925 kB to 725 kB raw). `web/src/lib/i18n/localeTables.ts` records how a table gets
there and what each surface waits for; the service worker precaches the chunks, so an installed
guest keeps their language offline.

## 2. The room — where the product is judged

The wall is what two hundred people look at all evening. It is also the surface with the
least engineering attention in most tools of this kind.

_Shipped and moved to §9: [2.3](#93-more-wall-layouts). **[2.1](#21-photo-missions-p1-effort-m-risk-low) and [2.2](#22-per-event-theming-p1-effort-s-risk-low) were shipped; 11.1 and 11.5 are retired, 11.2 and 11.3 stand without glass.** 2.6 (print station) and 2.7 (photobooth mode) were dropped — see [§7](#7-deliberate-non-goals)._

### 2.1 Photo missions (P1, effort M, risk: low)

> **Shipped** in [#77](https://github.com/Irony42/EventSlide/pull/77). Kept here rather than moved to §9: the retrospective below is written against the item it argued, and the numbering never changes.

**The highest-engagement feature in this document per hour of work.** The host defines a
short list of prompts — "a selfie with the couple", "the worst dance move", "someone
crying" — and guests see them as a checklist. The wall celebrates completions.

It changes the guest's relationship to the app: instead of "should I bother uploading
this", there is something to do. It reliably multiplies photo volume at events that use
it, and mechanically it is a table, a checklist screen and a wall overlay.

**Done, and the four questions the item did not answer are where all the work was.** The
table and the screens were an afternoon; these were not.

**What completes a mission: the guest tags, the host's verdict counts.** A tag is one tap
on the prompt itself before sending — no dialog, no second screen, which is the most a
guest with one thumb and under a minute of patience will spend. But a tag is a _claim_,
and what the wall reads is a _fact_: a mission is answered when at least one **published**
photograph names it, counted at read time. That single choice is what makes the hard case
hold with nothing enforcing it — a photograph tagged and then refused in moderation never
counted, so nothing has to un-count it, and the same is true of one hidden mid-evening,
deleted by its author inside the grace window, or taken down after somebody asked. A
stored `completed_at` would have needed unsetting from five places, and the first one
anybody forgot would have left a wall saying "fait" over a photograph the host had just
removed. **Host assignment was not built**: the moderation queue is the surface that has
to stay fast at 22:00, and a second write path into the same derived state is a second
thing to keep honest. The host's lever is the decision they already make.

**Once for the evening or once per guest: both, and it is a field.** `scope` decides
exactly one question — whether _another_ guest's photograph ticks _your_ row — and both
answers are load-bearing. All three examples above are per-guest, so that is the default:
a checklist that ticked itself because somebody across the room had already sent a selfie
would remove the only thing this feature adds. "La première danse" is the other kind, and
leaving a hundred and ninety-nine checklists open for a moment that is over is the same
mistake from the other end.

**What the wall shows: the standing list, and nothing that fires.** A burst per completion
was considered and declined on three grounds this document already holds. §11.2 concluded
that motion carries meaning only where it is rare, and a per-guest prompt at a
two-hundred-guest wedding is answered a hundred times. §11.3 gives this surface a measured
frame budget on a venue mini-PC that is also decoding a photograph and running Ken Burns.
And a three-second burst is legible only to whoever happened to be looking three seconds
ago, where a list is legible at any moment from ten metres — which is the actual job,
because nobody watches a projector continuously. So the celebration is watching the list
fill up. The panel renders **nothing at all** for an event with no prompts, which is most
of them: the twelve committed wall baselines are pixel-identical after this change, and
that was checked rather than assumed.

**What happens to a mission's photographs afterwards: nothing.** The tag is one nullable
column on `photos`. No endpoint lists photographs by mission, no screen groups them, and
the moderation queue, the wall playlist, the quota, the album export and the guest's own
list all ignore the field entirely. Deleting a prompt is `ON DELETE SET NULL`, never
`CASCADE`: it removes a sentence and unfiles the photographs, and removes none of them —
which is also why each row has its own edit rather than only a bin, since correcting a
typo by delete-and-recreate would silently take four photographs out of the count they
were already in.

Two ceilings came out of it, both product rules rather than validation: **twelve prompts
per event**, which is where the list is still readable at ten metres and still scrollable
under a thumb, and **sixty characters** per prompt, against a caption's hundred and forty,
because a caption has the width of the wall and a prompt has a third of a panel.

Deliberately not built, and each of these is a separate item if it is ever wanted: a
leaderboard, notifications, per-guest scoring (all §7), tagging a **video** clip — which
is the same one-line idea and a whole second pipeline, since a clip has no `photos` row
until its transcode finishes — and any reordering of the list, which is creation order.

_Landed afterwards:_ tagging a video clip with a mission was built later ([#436](https://github.com/Irony42/EventSlide/pull/436), migration 027), and each photograph of a batch keeps the mission selected when it was picked ([#435](https://github.com/Irony42/EventSlide/pull/435)). The wall's list is no longer the only surface: [#656](https://github.com/Irony42/EventSlide/pull/656) puts the missions in the guest invitation, [#657](https://github.com/Irony42/EventSlide/pull/657) gives them a column on the spotlight layout and [#658](https://github.com/Irony42/EventSlide/pull/658) shows a full-frame mission card every sixth photograph. On the spotlight the photograph then stays centred and full size: the list stands in the letterbox beside a narrow photograph and folds into a one-prompt corner card over a wide one (08/12, `missionPlace.ts`). That fold is the one movement on these surfaces and plays when the shape of the photograph changes, never when a prompt is answered, so the argument against a per-completion burst stands.

### 2.2 Per-event theming (P1, effort S, risk: low)

> **Shipped** in [#27](https://github.com/Irony42/EventSlide/pull/27). Kept here rather than moved to §9: the retrospective below is written against the item it argued, and the numbering never changes.

The token architecture makes this nearly free: a host picks an accent hue, a font pairing
and a frame style, stored in event settings and applied as a `:root` override. A wedding
in dusty pink and a corporate launch in the company's blue should not look like the same
product, and today they do.

Constraint: contrast is validated server-side against the token contract, so a host
cannot choose a palette that makes captions unreadable at ten metres.

### 2.4 Guestbook messages (P2, effort S, risk: low)

> **Shipped** in 3.5.0 and 3.7.0, as spec 01 (six pull requests: [#295](https://github.com/Irony42/EventSlide/pull/295), [#301](https://github.com/Irony42/EventSlide/pull/301), [#304](https://github.com/Irony42/EventSlide/pull/304), [#310](https://github.com/Irony42/EventSlide/pull/310), [#298](https://github.com/Irony42/EventSlide/pull/298), [#312](https://github.com/Irony42/EventSlide/pull/312)) and spec 15, the console ([#345](https://github.com/Irony42/EventSlide/pull/345), [#350](https://github.com/Irony42/EventSlide/pull/350), [#352](https://github.com/Irony42/EventSlide/pull/352), [#355](https://github.com/Irony42/EventSlide/pull/355)). Kept here rather than moved to §9: the item's own text below is the argument it shipped under, and the numbering never changes.
>
> **What is not as argued.** The item cost "one table and one wall component" and "reuses the entire moderation path". It cost more: a guest writes up to 500 characters over 8 lines, at most 3 messages each and 500 per event (`src/domain/guestbook/`); the messages follow the event's moderation mode but are decided in their own tab of the console and of the phone console, with their own undo rule; and the operator can take one down without reading it ([#312](https://github.com/Irony42/EventSlide/pull/312)). A message also travels in the album export ([#298](https://github.com/Irony42/EventSlide/pull/298)) and, with the guest's consent, in the photo book (4.3). The typeset card on the wall is built ([#310](https://github.com/Irony42/EventSlide/pull/310)).

Text wishes from guests, moderated in the same queue, shown between photos in a typeset
card. Costs one table and one wall component, and it captures the thing people most
regret not having afterwards. Reuses the entire moderation path.

### 2.5 Highlights reel (P2, effort M, risk: low)

> **Shipped, in a different shape**, in 3.5.0 as part of spec 08, "favourites and best-of": [#293](https://github.com/Irony42/EventSlide/pull/293), [#302](https://github.com/Irony42/EventSlide/pull/302), [#308](https://github.com/Irony42/EventSlide/pull/308) (migrations 020 `photo_highlights` and 021 `highlight_reels`). Kept here rather than moved to §9: the item's own text below is the argument it shipped under, and the numbering never changes.
>
> **What differs.** The reel is not a sequence the wall plays at the end of the night. It is a file: the host stars photographs (key `F`) or takes the twenty most liked, and the box renders an MP4 of 3 to 60 photographs by default, 4 seconds each by default, 1280x720, no audio (`ffmpegReelRenderer.ts`), which the host plays and downloads from the Best-of page; the favourites also download as a ZIP. The selection is the host's, with a most-liked pre-selection, not an automatic "most-reacted" ranking. A mail announces a finished film ([#589](https://github.com/Irony42/EventSlide/pull/589)).

At the end of the night, a two-minute sequence of the most-reacted photos, slower and
tighter than the ambient loop. Also the natural artefact to hand the host afterwards.
Reaction tallies and `rankedPhotos` already exist.

### 2.8 Schedule overlays (P3, effort S, risk: low)

> **Shipped** in 3.14.0 as spec 21, scheduled announcements: [#471](https://github.com/Irony42/EventSlide/pull/471), [#472](https://github.com/Irony42/EventSlide/pull/472), [#473](https://github.com/Irony42/EventSlide/pull/473), [#474](https://github.com/Irony42/EventSlide/pull/474) (migration 029). Kept here rather than moved to §9: the item's own text below is the argument it shipped under, and the numbering never changes.
>
> **What it grew into.** Two kinds instead of one card: a **full-screen** announcement (a countdown band at the top of the wall, then a full-screen card at the hour for 10 to 120 seconds) and a **discreet** one (a small pill over the photos for 5 to 30 minutes while the slideshow goes on). At most 50 per event, schedulable up to 60 days ahead (`src/domain/announcements/announcementRules.ts`). The band gives way to a running photo challenge's banner. The wall remote of spec 40 ([#615](https://github.com/Irony42/EventSlide/pull/615), unreleased) can also cut one short.

"Cake at 22:00", "Speeches at 21:00" — a timed card the host schedules in advance. The
wall is the only screen everyone is already looking at, so it is the right place to
announce something, and hosts currently do it by shouting.

### 2.9 Host brand (P2, effort S then M, risk: low)

> **Shipped** in 3.5.0 as spec 03: the welcome message [#296](https://github.com/Irony42/EventSlide/pull/296), the logo upload [#303](https://github.com/Irony42/EventSlide/pull/303), the logo shown to guests and on the wall [#305](https://github.com/Irony42/EventSlide/pull/305). A logo photographed with a phone is accepted since [#620](https://github.com/Irony42/EventSlide/pull/620), and the create-event flow asks for the logo straight away since [#559](https://github.com/Irony42/EventSlide/pull/559). Kept here rather than moved to §9: the item's own text below is the argument it shipped under, and the numbering never changes.

The host's own words and logo on what guests and the room see (spec 03). **Message first**: a free
text of at most 280 characters on the join page, the upload page and the empty wall (shipped with
`welcomeMessage`). Then the logo (PNG, JPEG or WebP, re-encoded; SVG refused), on the same three
surfaces. No fixed ornament over photographs on the wall; a recurring welcome card in the loop is
left to be specified once with 2.4 and 2.8.

### 2.10 Printable table cards and poster (P3, effort M, risk: low)

> **Shipped** in 3.5.0 as spec 02: [#290](https://github.com/Irony42/EventSlide/pull/290), [#291](https://github.com/Irony42/EventSlide/pull/291), [#307](https://github.com/Irony42/EventSlide/pull/307). Kept here rather than moved to §9: the item's own text below is the argument it shipped under, and the numbering never changes. It grew afterwards: fifteen card designs ([#520](https://github.com/Irony42/EventSlide/pull/520)), then a workshop layout ([#531](https://github.com/Irony42/EventSlide/pull/531)); the event's colour and logo are drawn into the printed QR.

Spec 02. `/admin/events/:slug/print` draws A6 cards (4 per sheet), an A5 or an A4 poster from the
server's join link, in the language of the evening, and hands it to the browser's own print
dialog ("Save as PDF" included): no server PDF, no new route. Numbered 2.10 because spec 03's
host brand took 2.9.

### 2.11 Voice message in the guestbook (P2, effort L, risk: medium)

> **Shipped** in 3.14.0 as spec 25, nine pull requests: [#489](https://github.com/Irony42/EventSlide/pull/489), [#490](https://github.com/Irony42/EventSlide/pull/490), [#491](https://github.com/Irony42/EventSlide/pull/491), [#492](https://github.com/Irony42/EventSlide/pull/492), [#493](https://github.com/Irony42/EventSlide/pull/493), [#494](https://github.com/Irony42/EventSlide/pull/494), [#495](https://github.com/Irony42/EventSlide/pull/495), [#496](https://github.com/Irony42/EventSlide/pull/496), then [#499](https://github.com/Irony42/EventSlide/pull/499), which opens a sealed voice book at the reveal of a disposable-camera evening (migration 032, [ADR 0014](adr/0014-guestbook-voice.md)). Kept here rather than moved to §9: the item's own text below is the argument it shipped under, and the numbering never changes.

Spec 25. A guest records up to a minute and the host hears it from the moderation console; it is **never** on the
wall and never in the shared gallery or the book. It is a line of the guestbook of 2.4 (same moderation, same
ceilings, same erasure), an AAC/MP4 file made by the box's `ffmpeg`, kept secret on request until the evening is closed
or the owner opens it, carried by the verified archive, and queued on the phone when there is no network. The
**Mariage** template turns it on; an https address is required. No transcription: this is not what 9.6 declined,
which sent the sound to a recognition service; a recording stays on the box, and the optional caption is the
text for a host who cannot listen. A real iPhone recording is a manual check, not an automated one.

### 2.12 Disposable camera (P2, effort L, risk: medium)

> **Shipped** in 3.14.0 as spec 23, in five stacked pull requests: [#477](https://github.com/Irony42/EventSlide/pull/477), [#479](https://github.com/Irony42/EventSlide/pull/479), [#480](https://github.com/Irony42/EventSlide/pull/480), [#482](https://github.com/Irony42/EventSlide/pull/482), [#483](https://github.com/Irony42/EventSlide/pull/483), with the retouches after the 17 November demo in [#484](https://github.com/Irony42/EventSlide/pull/484) and the integration into main in [#498](https://github.com/Irony42/EventSlide/pull/498). Kept here rather than moved to §9: the item's own text below is the argument it shipped under, and the numbering never changes.

Spec 23. A mode in which the guests photograph without seeing the result and everything is shown at once ("on envoie
la pellicule au développement"): the photographs stay hidden from the other guests and the room until a moment the host
chooses (an hour, or a button), each guest has a limited number of poses (the existing `maxPhotosPerGuest`), and the screens
may wear a film look. It answers the one competitor feature the 1 November report marked as partial (POV, Lense:
deferred reveal, a limited roll, a film filter) **without a second capture surface**: the picker stays the system's.

**Built so as not to be a second product.** The reveal is a **gate on the event in front of the moderation gate of each
photograph, not a new state of a photograph** (`docs/adr/0013-reveal-gate.md`): `visibleStatuses(reveal, now)` is the
one door every public reader asks (the wall, the guests' feed, the podium, the reactions, the shared gallery, the media
route), "revealed" is a function of the server's clock read at the request (no sweeper, no scheduled task, no column on
`photos`), and the mode is a group of the settings JSON (`reveal`, merged key by key like `wall`): **no migration**. Moderation is
unchanged and combines with it: the console sees everything as it arrives, which is the review period. The film look is
a CSS filter on screen, never a re-encode: the originals stay clean. The wall wears a **light** version of it (one filter
function, `WallMedia.module.css`) because the measurement of 11.3's budget found the shared recipe costs the spotlight, and
only the spotlight, about 60 % of its frame rate on a software-rendered machine (46 to 19 frames a second, floor 24; one
function: 27; every other layout unchanged; zoom off, free): see `tests/e2e/perf/film-look.spec.ts`. The wall's own ladder
(`budget.ts`) is the net under it, since its zoom rung (the second, after the decor since 12/12) removes the zoom the filter is expensive under. **Not built:** the
"first developing screen" on the wall (the same filter animated for 1.5 s), which the spec allowed only if the budget did,
and which the measurement says it does not on the busiest layout; and the inset vignette, which does not paint on an
`<img>` and would need a wrapper element around every layout's image.

Delivered in five stacked pull requests: **1** the server (this gate, `POST /events/:slug/reveal`, the `reveal` blocks of the
wall, the phone and the gallery, the notice clauses), **2** the host (settings section, console banner, the template),
**3** the room (the waiting wall, the switch at the hour), **4** the guest (the roll, the limited picker, the undeveloped
thumbnails), **5** the film look and its measured budget. All five are built; see `docs/API.md` and `docs/UPGRADING.md`. The 1 November report's "partial" row for this feature (a cap and moderation existed; no scheduled reveal, no filter) is now complete.

---

## 3. Host control

_Shipped and moved to §9: [3.1](#94-moderation-on-a-phone), [3.4](#95-scheduled-open-and-close). **[3.5](#35-event-templates-p3-effort-s-risk-low) is shipped and stayed in place.**_

### 3.2 Pre-sorted moderation queue (P2, effort L, risk: medium)

> **Not built.** There is no scoring model and no ONNX dependency in the tree.

Not auto-rejection — **ranking**. A local model (ONNX Runtime, on the box, no network)
scores each photo for likely-unwanted content, blur and near-duplication, and the queue
surfaces the doubtful ones first while an eighty-photo burst of good shots can be
approved in one gesture.

Constraints that are not negotiable: nothing is ever rejected automatically, the score is
advisory and visible, and no photo leaves the machine. A cloud moderation API would be
easier and is refused for exactly that reason.

### 3.3 Live moderator presence (P2, effort S, risk: low)

> **Not built.** No "someone is looking at this one" signal exists on the event stream or in the console.

Two moderators working the same queue currently double-review and race each other. The
SSE channel already exists; broadcasting "someone is looking at this one" is a small
addition to it.

### 3.5 Event templates (P3, effort S, risk: low)

> **Shipped** in [#28](https://github.com/Irony42/EventSlide/pull/28). Kept here rather than moved to §9: the retrospective below is written against the item it argued, and the numbering never changes.

Wedding, birthday, conference and party presets: moderation mode, retention, layout,
theme, mission list. A host creating their first event should not have to have opinions
about seven settings, and the defaults for a corporate launch are genuinely different
from a family party's.

---

## 4. After the event

The evening ends and the photos are worth more than they were during it. This is the part
most tools abandon.

_**[4.1](#41-shared-gallery-link-p1-effort-m-risk-medium) is shipped and stayed in place.**_

### 4.1 Shared gallery link (P1, effort M, risk: medium)

> **Shipped** in [#84](https://github.com/Irony42/EventSlide/pull/84). Kept here rather than moved to §9: the retrospective below is written against the item it argued, and the numbering never changes.

A link the host sends afterwards: the published album, optionally password-protected,
with an expiry, where guests download full-resolution originals — including the ones they
took themselves.

The day-after card on the event page ("Envoyez l'album à vos invités") is the nudge for it. Its "finished"
is the status (closed or archived) with a published photograph, and it is lighter on purpose than spec 43's
(`finishedAt`: ten guest photographs and four quiet hours, which the event answer cannot give without a new read).

Risk: it is the product's first genuinely public read surface, so it needs signed
short-lived media URLs rather than the per-request authorization the app uses internally,
plus its own rate limiting and a `noindex` policy. Worth doing carefully; the "can you
send me the photos" message is the single most common thing a host gets the next day.

**Done, and the risk paragraph was the easy half.** Signed URLs, a limit and a `noindex`
were a day; the questions the item did not ask were the rest.

**What a link shows: what the wall showed, and nothing the host kept back.** Not the
host's own album, which keeps `hidden` photographs — "take it off the wall" is the host
deciding who sees a photograph, and a link forwarded to every guest and beyond is a bigger
room, not a smaller one. The status is read on every request rather than snapshotted, so
a photograph taken down after the link went out is gone from it on the next page load.

**Whose authority a link is.** A link is an owner's decision handed out, so it grants
only while the account that made it still owns the event — read from storage on every
request, the same rule sessions follow. An operator suspending an account, or an owner
demoted to moderator, ends their links at once; re-enabling gives them back. The console
shows whether the link actually opens, computed by the rule the gallery asks, because a
co-owner's switched-off link is the one case a host cannot see from its dates.

**Why the address is shown once.** Only the token's digest is stored — a copy of the
database, a backup on a USB stick, opens no gallery — so the console cannot show the URL a
second time. A host who loses it makes a new one, and making a link replaces the current
one in the same transaction: that is also the lever for a link that has gone further than
meant. One link per event keeps the host's model to one sentence, "the link I sent".

**Revocation is immediate, not "after the hour".** Media URLs are signed for an hour and
bind the link, the photograph, the rendition and the expiry — and every request re-reads
the link anyway, so switching it off kills every URL it ever issued on the next request.
The ZIP re-checks before every entry and aborts rather than ending early but well formed,
because a truncated archive that looks complete is how a family thinks it has the album.

**The fakes said yes three times where the real adapters said no.** The first cut checked the
link while _listing_ the archive's entries and was green on the recording writer, which
pulls one entry at a time; `archiver` queues every entry it is handed at once, so the
check ran for the whole album before the first byte left — measured, a link revoked after
the first chunk still delivered all of it. The same archive read the album through the
export's row stream, and better-sqlite3 refuses every write on the connection while a
statement is iterating: 600 of 602 uploads on another event failed during one download.
Both are now held by a test over the real `archiver`, filesystem and SQLite
(`galleryArchive.test.ts`), the check runs when an entry's bytes are read, and the album
is read in pages — the host's own export too, since the writer below makes a row stream
hold its statement for the whole download. The third was found on the `archiver` 8 bump:
a client that closed the tab left one open file per queued photograph, because the writer
handed `archiver` every entry at once and nothing closed them afterwards (292 of 300
generators and 55 of 60 real files, measured). The writer now asks for an entry only when
it is about to write it and closes what it was handed when the client goes, for the host's
download and for the link holder's alike; `archiverWriter.test.ts`, `galleryArchive.test.ts`,
`albumExport.test.ts` and `albumAbort.test.ts` (a real socket) count the sources.

**Every dead link is one sentence.** Expired, revoked, mistyped, creator switched off,
event purged: one `404`, byte for byte. The reader may be somebody the link was forwarded
to, and "the host took this back" is not theirs to learn.

**The password is a second factor, not a gate on the token.** Posted in a body, hashed by
the account hasher under the account policy, answered with a two-hour `HttpOnly`,
`SameSite=Strict` cookie scoped to the gallery's API, and limited per client **and** per
link, failures only — so a guesser gets a few tries from anywhere and a few dozen in total,
while thirty relatives unlocking the same album on the morning after spend none of it.

**The GPS was already gone.** The feared defect — a public link serving the coordinates of
a family home — does not exist, because the stored `original` is ingest's re-encode with
every metadata block dropped. The end-to-end journey downloads through a real browser and
reads the bytes to hold that, rather than trusting it.

Counted since 3.5 (decision of 1 November 2026): how many times the link was opened and how many ZIPs were launched, as **one integer per event and UTC day**, shown to the host on the statistics page and never tied to an address, an agent, a link or a person. That is a count, not a record of who opened what, and it leaves the box nowhere (the product keeps no telemetry, [SECURITY.md](SECURITY.md) §9).

Deliberately not built: per-guest links, several links per event, tracking of who opened what or of which photograph was downloaded, author names on the tiles — a first
name was shown in the room, and a forwarded link is a wider audience — and a clip player in
the viewer: the gallery is for keeping the evening, and a clip downloads as its transcode.
The guest's own photographs are §4.2, which this does not replace.

### 4.2 Guest recap (P2, effort S, risk: low)

> **Not built.** Checked on 5 December 2026: there is no recap route, page or setting. What exists next to it: during the evening a guest sees their own uploads and the evening's feed on their phone and can save a photograph from the feed ([4.5](#45-saving-from-the-feed-p1-effort-m-risk-medium)); afterwards the shared gallery link ([4.1](#41-shared-gallery-link-p1-effort-m-risk-medium)) holds the whole album, not "yours". "The eight you appear in" would need face matching, which [§7](#7-deliberate-non-goals) allows only as an opt-in, on-device feature; nothing like it exists.

The device token already identifies a guest, so "your twelve photos from the night, and
the eight you appear in" is a page, not a mail merge. Delivered as a link the host
forwards; **no email infrastructure**, which keeps SMTP out of a self-hosted deployment.

### 4.3 Photo book export (P3, effort L, risk: medium)

> **Shipped in 3.15** (spec 26, six pull requests: [#506](https://github.com/Irony42/EventSlide/pull/506), [#507](https://github.com/Irony42/EventSlide/pull/507), [#510](https://github.com/Irony42/EventSlide/pull/510), [#513](https://github.com/Irony42/EventSlide/pull/513), [#516](https://github.com/Irony42/EventSlide/pull/516), [#517](https://github.com/Irony42/EventSlide/pull/517), on top of the first version, [#289](https://github.com/Irony42/EventSlide/pull/289), [#300](https://github.com/Irony42/EventSlide/pull/300), [#306](https://github.com/Irony42/EventSlide/pull/306), [#309](https://github.com/Irony42/EventSlide/pull/309), [#311](https://github.com/Irony42/EventSlide/pull/311)): three styles, a selection by length, the guest book,
> and a printer version (an interior of 216 mm with trim and bleed boxes, and a two-page cover; the spine is
> composed at the printer). Colour profiles (PDF/X, ICC) and an automatic spine are not done.

A print-ready PDF with a sensible layout, bleed and page order. Genuinely valuable and
genuinely fiddly — colour profiles, DPI and a layout engine that handles mixed
orientations without looking automatic.

### 4.4 Export-then-purge (P2, effort S, risk: low)

> **Shipped, in a different shape**, in 3.14.0 as spec 22: [#475](https://github.com/Irony42/EventSlide/pull/475), [#476](https://github.com/Irony42/EventSlide/pull/476), [#478](https://github.com/Irony42/EventSlide/pull/478), [#481](https://github.com/Irony42/EventSlide/pull/481) (migrations 030 and 031). Kept here rather than moved to §9: the item's own text below is the argument it shipped under, and the numbering never changes.
>
> **What differs: it is verify-then-warn, not one action.** The host asks for a verified archive (a ZIP with a `MANIFEST.sha256` the box reads back in full before offering it), kept on the box for 7 days by default (`EXPORT_TTL_DAYS`) and never past the album's purge. The event page shows the deletion date, owners are mailed 14, 3 and 1 day before the purge when `SMTP_URL` is set, and deleting an album early asks for a word when no complete archive was sent in full. **The purge itself never waits for an archive**: it logs `archive=served|sealed|incomplete|stale` for what it left behind. "Somewhere the host chooses" is the operator's `npm run export -- --due-within 14 --to <folder>`, run from cron ahead of `npm run purge`; a host cannot pick a destination. An offboarded client can export during its grace period.

Retention already purges. The missing half is one action that writes the archive
somewhere the host chooses, verifies it, and _then_ deletes — so honouring a retention
promise does not mean losing the album.

### 4.5 Saving from the feed (P1, effort M, risk: medium)

> **Shipped** in 3.14.0 as spec 24, four pull requests: [#485](https://github.com/Irony42/EventSlide/pull/485), [#486](https://github.com/Irony42/EventSlide/pull/486), [#487](https://github.com/Irony42/EventSlide/pull/487), [#488](https://github.com/Irony42/EventSlide/pull/488) (the setting, the route with the notice clause, the Save button with its per-platform strategy, and the `guestSaves` statistic). This note read "in progress; the buttons have not landed" until the 5 December 2026 audit, and was wrong for several releases. Kept here rather than moved to §9: the item's own text below is the argument it shipped under, and the numbering never changes.

A guest sees the evening's photographs on their phone and could only ask the host for one, or take a
screenshot of a 480 px thumbnail. A guest can now keep a photograph, one at a time, from the feed: **the
`display` rendition (2560 px, no location, no device), never the original**, which stays the host's and the
shared gallery's (§4.1). It is the gesture of the evening, as the gallery link is the gesture of the morning
after: the guest's token lives 36 hours, then the link takes over.

What it deliberately is not: **not a second gallery** (no ZIP, no clip, no full resolution, no link to hand
on), **not an access control** (the `display` rendition is public already, so the host's switch governs what the
product offers and promises, and says so), and **nothing kept on the server** (no row of who saved what).
The route is the guest's own (`GET …/photos/:id/save`, cookie only, no signed address), refuses like a
photograph that does not exist, and carries three bounds sized for a room that shares one address. The
notice gains a clause the host's switch decides (a copy a guest saved cannot be taken back), so the
revision moves with the switch.

---

## 5. Security, privacy and trust

Nothing here is optional for a product that holds photographs of other people's
families. 2.0 covers the controls in [SECURITY.md](SECURITY.md); these are the gaps.

_**[5.1](#51-consent-notice-on-join-p1-effort-s-risk-low) is shipped and stayed in place.**_

### 5.1 Consent notice on join (P1, effort S, risk: low)

> **Shipped** in [#83](https://github.com/Irony42/EventSlide/pull/83). Kept here rather than moved to §9: the retrospective below is written against the item it argued, and the numbering never changes.

One screen, before the first upload: what happens to a photo, who sees it, how long it is
kept, and how to have it removed. Sourced from the event's actual retention setting, so
it cannot promise something the configuration contradicts.

This is both a GDPR obligation and a trust affordance. A guest who understands where a
photo goes uploads more, not less.

**Done, and "sourced from the retention setting" turned out to be one setting of four.**
Every sentence of the notice is a value the server derives from the setting that decides
it (`src/domain/privacy/privacyNotice.ts`) and the phone words in the guest's language:
moderation decides whether a person looks before the wall, retention decides the deletion
line — said as "no automatic deletion" when there is none, because that is what the
product's default does — and the self-delete switch, its window **and the moderation mode**
decide whether the guest can take a photo back. The third is the one prose gets wrong: a
guest can only delete a photo that is not on the wall, and under auto-publication every
photo is on the wall on arrival, so a notice promising fifteen minutes there is a delete
button the server refuses. The only removal path it names is asking the host; there is no
self-service "delete everything I sent" to point at, because that is §5.2. The upload
screen's own header said "after validation" on every event and was false under
auto-publication — it now reads the same value, and so does the line a finished video
shows.

**Not a modal, and not on the join.** The notice stands where the picker will be, inside
the composer, and only the controls that pick and send a **new** photo wait behind it: a
guest who opened the page to see their own photos is never stopped. Photos already chosen
keep their way to the server — the queue's retry and the offline outbox included — because
they were chosen under the notice the guest had read, and holding them back is how a
queued photo expires on the phone for a change the host made. After "J'ai compris" focus
moves to "Ajouter des photos", so the gate costs one tap, once.

**Once per device, and the device is the guest row.** The acknowledgement is two columns
on `guests` (migration 006) — the row the `es_guest` token names — rather than a
`localStorage` key, for two reasons. Whether a guest must read it again is a comparison
between what they read and what the configuration says now, which is a rule and belongs in
the domain rather than in a browser; and the upload screen's session is per tab, while the
row is the same phone when it re-scans the code tomorrow. The stored revision is readable
text (`publication=afterReview;audiences=wall+organisers;retention=30;selfRemoval=900`), so
"what was this guest told?" is answered by reading the column.

**Asked again whenever it reads differently, and only then.** A host who changes retention,
moderation or the self-delete window mid-evening has changed what happens to the next
photo, so every guest who read the old notice sees the new one — titled "Ces informations
ont changé" — before their next upload, and the page learns it on open and whenever it
comes back into view. A "more protective" change is asked about too: the rule has no
judgement in it to get wrong, and the cost is one tap. Captions, reactions, clips, the
per-guest cap, the theme and the wall language change nothing about a photo and leave every
acknowledgement valid.

**Not a gate on the upload routes, deliberately.** The server records the acknowledgement
but does not refuse a photo without one. A refusal there would sit in front of the offline
queue, whose drain after a host's mid-evening change would meet it with photos taken under
the old notice; what it would stop is a client that skipped the screen on purpose, which is
not a guest who was left uninformed. A tap whose request is lost is kept on the page and
replayed on the next read, so a guest who read the notice offline is not asked twice.

**The seam §4.1 lands on.** Who sees a photo is a list (`wall`, `organisers`) rather than
two sentences, so the shared gallery link is one more audience: one conditional in
`privacyNoticeFor`, one sentence per language in `upload.noticeAudiences` (which is keyed
by the type and refuses to compile until all five tables have it). Because the revision is
built from the list, only the guests of an event whose host turns sharing on are asked to
read the notice again.

_Landed afterwards (pre-opening review R1):_ `guestFeed` is a fourth audience, on every event, because the guest feed « Les photos de la soirée » shows a guest's published photo with first name and caption on every other guest's phone and the notice did not say so. The revision changes, so every guest is asked again.

_Landed with §4.1, with one reversal:_ `sharedGallery` is on every event, with no
conditional. "A link exists" is false for the notice nearly every guest reads — before an
upload, while the event is live, hours before a host makes the link — and nobody is asked
again after the event closes, so the conditional would have been the promise the
configuration later contradicts. What is true when the guest reads it is that the host
_may_; the sentence says that. Every guest of every event is therefore asked once more,
which is what "the notice reads differently" is supposed to do.

### 5.2 Guest self-service erasure (P2, effort S, risk: low)

> **Shipped** in [#274](https://github.com/Irony42/EventSlide/pull/274). Kept here rather than moved to §9: the item's own text below is the argument it shipped under, and the numbering never changes.

"Delete everything I sent" from the guest's own page, independent of the moderation grace
window. Article 17 in practice, and the cascade already makes it a single operation.

**Shipped.** `DELETE /api/events/:slug/guests/me`, a "Supprimer tout ce que j'ai envoyé" button under "Vos envois" and a
confirmation in plain words (what goes, that it is irreversible, what it cannot reach). It removes photographs, clips (queued
ones with their staged source), captions, reactions and the display name, ignoring the moderation state, the self-delete switch
and the grace window, and tells every screen at once (`photo.deleted` per photograph, then `guest.erased`). **Not** done, on
purpose: an identity check for a lost token (the phone says to ask the organiser, who can delete any photograph), an audit line
(the log is content-free and a guest has no account), and any reach into a copy the host already exported or a backup (said in
the dialog). A revoked guest may erase (this route only). The privacy notice names the button on every event and carries it as the `selfErase=phone` clause of its revision, so every guest is asked once more.

### 5.3 TOTP for host accounts (P2, effort M, risk: low)

> **Partly built: for the operator's account only.** [#130](https://github.com/Irony42/EventSlide/pull/130) (migration 011) added TOTP (RFC 6238, no new dependency), ten recovery codes and a step-up confirmation, but for an account that operates the box, and it is asked for only when the box sets `REQUIRE_OPERATOR_2FA` and `MFA_ENCRYPTION_KEY` ([SECURITY.md §19](SECURITY.md)). **An event owner or moderator cannot enrol a second factor**, which is what this item argued; that part is not built.

A host account controls every photo of an event. A password and a rate limit are thin for
that, and the accounts are long-lived.

### 5.4 Moderation audit log (P2, effort S, risk: low)

> **Not built.** The append-only `audit_log` exists ([10.8](#108-an-audit-log-of-operator-actions-p2-effort-s-risk-low)) and `subject_type` admits `photo`, but the only photograph entries are the operator's take-down and restore (`photo.takenDown`, `photo.restored`). A host's or moderator's publish, refuse and hide decisions are not logged; "who put that on the screen" is still answered only by the last `PhotoReview` on the photograph.

Who published what, and when. The `PhotoReview` on the entity already records the last
decision; an append-only log answers "who put that on the screen" after the fact, which
matters most in exactly the situation where it is asked.

### 5.5 Encryption at rest (P3, effort M, risk: medium)

> **Not built.** The media root is plain files behind `createFsMediaStore`; the only encryption in the tree is the operator's TOTP secret (`MfaVault`).

Age-encrypted media with a key held outside the media root, for hosts whose venue
machine is not physically secure. The `MediaStore` port makes it an adapter.

---

## 6. Operations

A self-hosted product lives or dies on whether one person can run it.

| Item                              | P   | Effort | Note                                                                                                                                                                                                                                                 |
| --------------------------------- | --- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Docker image and one-file compose | P1  | S      | **The row was stale, not the work undone.** The image, `compose.yaml` and the README install shipped with 2.0; this note went on saying "today it is Node, a build and a `.env`" long after they did. What was genuinely missing is below the table. |
| Prometheus metrics                | P2  | S      | Upload latency, queue depth, SSE subscribers, quota headroom. **Not built.**                                                                                                                                                                         |
| Raspberry Pi kiosk image          | P2  | M      | The wall's natural hardware: boot straight into the display URL in kiosk mode. **Not built.**                                                                                                                                                        |
| S3 / MinIO media adapter          | P2  | M      | The `MediaStore` port exists for this. Needed by anyone running more than a handful of events. **Not built**: the filesystem store is the only adapter.                                                                                              |
| 1.0 migration script              | P2  | S      | Reads a 1.0 SQLite file and photo directory, creates one event per `partyId`, re-ingests through the 2.0 pipeline — which is what finally strips the EXIF that 1.0 stored. **Not built.**                                                            |
| Multi-event workspace             | P3  | L      | **Superseded by [§10](#10-running-a-box-for-other-people--site-administration).** This row said "a different product shape; only worth it with real demand" — the demand arrived, so it is argued properly there rather than as a line in a table.   |

**What the Docker row was actually missing was proof, and one honest gap.** The image
made seven promises that nothing checked: the distribution's `ffmpeg` with the two
encoders `probeFfmpegCapability` names, native modules that load in the runtime rather
than only in the builder, no devDependencies and neither static ffmpeg package, a first
boot against an empty volume, a readable refusal when a secret is missing, a working
healthcheck, and a non-root process. All seven are properties of the artefact, so none of
the six rings can reach them — `npm run verify` is green on a tree whose image has no
`ffmpeg` in it. `scripts/verify-image.sh` now asserts each one and CI runs it on every
push. Three real defects turned up while writing it: `compose.yaml` published on every
interface while telling Express there was one proxy in front (a guest could forge
`X-Forwarded-For` and mint a fresh rate-limit bucket per request), it inherited Docker's
10 s stop timeout against a 15 s shutdown backstop, and the README's install block set a
plain-http `PUBLIC_URL` that `NODE_ENV=production` refuses at boot — so the documented
one-command install did not start. All three are fixed.

**The gap that is left is real and is not a Docker problem.** The server never terminates
TLS and production refuses a non-localhost `http://` `PUBLIC_URL`, because the host's
session cookie is `Secure`. Together those mean **a venue with no domain name and no
certificate cannot run EventSlide**, which is precisely the Raspberry-Pi-under-the-
projector case two rows below. The refusal is correct — the alternative is a login form
that never logs in — but "self-hosted on one box in a building" and "you must have public
DNS and a certificate" are in tension, and the resolution is a product decision rather
than a packaging one. It belongs on this list as its own item before the kiosk image is
worth building.

**Retention scheduling is no longer on this list — it shipped.** It was the ugliest gap
here, because its absence was not a missing feature but a false statement: the setting
existed, the host was shown a confirmation, `purgeExpiredEvents` was written and tested,
and nothing ever called it. An event now expires on its own (hourly by default, tunable
or disabled with `RETENTION_SWEEP_INTERVAL_MINUTES`) and `npm run purge` runs the same
sweep on demand for anyone whose cron owns the schedule. See
[SECURITY.md §11](SECURITY.md#11-deployment-posture).

**Backup and restore is no longer on this list either — it shipped, and it had to ship
in the same breath as the retention sweep.** The note against it read "retention
promises are unsafe without this", which was exactly right: deleting on a schedule
without a tested restore is how a wedding album goes for good. `npm run backup` writes a
directory holding a `VACUUM INTO` snapshot of the database, the media root, and a
manifest of counts and SHA-256 checksums; it re-reads every byte it just wrote before it
reports success, because a backup command that exits 0 having written nothing useful is
the failure nobody notices until it matters. `npm run restore` verifies the whole archive
before it touches anything, refuses a target that still holds a database or any media
unless `--force` is given, and checks the restored migration ledger against the running
build so an archive that would not boot is discovered by the person doing the restore.
The round trip is proven at ring 6 by backing up a live server, destroying both halves,
restoring, and booting a second server that serves the same wall. See
[SECURITY.md §11](SECURITY.md#11-deployment-posture).

**It shipped for a source checkout, and not for the install the README leads with.**
`npm run backup`, `backup:verify`, `restore` and `purge` are `tsx` scripts under
`scripts/`, and the runtime image carries `dist/` and production dependencies only — no
`scripts/`, no `tsx` — so an operator who installed the documented way had no documented
way to back up the album. SECURITY.md admitted it in one paragraph at the end of §11, the
README gave the npm commands without a word, and this section called the item shipped.
The ring-6 proof above could not see it, because it runs the scripts from the checkout;
none of the six rings runs Docker. `tsconfig.ops.json` now compiles the three commands
into `dist/ops/`, the README and §11 give the `docker compose exec` and `run --rm` forms
and settle where an archive lands, why a restore waits for the server to stop, whose
files it writes and why there is no migration step, and `scripts/verify-image.sh` backs
up a running container, verifies, purges, restores and boots on the result on every
push. Writing that check turned up three more defects on the same path: the bare
`backup` could not write anywhere in the image, its default resolving against a
read-only `/app`; a restore replaced the media root with a new `0755` directory where the
Dockerfile had made a `0700` one; and the commands' own output told the operator to run
npm scripts the container does not have. All three are fixed.

---

## 10. Running a box for other people — site administration

Everything above this point assumes the person who installed EventSlide is the person
whose wedding it is. This category assumes the opposite: **an operator runs one instance
for many clients** — a couple, a company launch, a school gala — creates the event, hands
the client the keys to their own evening, and never touches their photographs.

That is a different product shape, and the code does not have it. Today a `User` is an
account with no site-level role at all; the roles that exist (`owner`, `moderator`) belong
to an _event_, and the first account is whatever `BOOTSTRAP_OWNER_EMAIL` said. There is no
record of a client, no way to invite one, and the invitation flow of 2.x created an
account with a password **read out loud to the person** — which works once, in the same
room, and is exactly what will not do when the invitee is a bride you have never met.

> Numbered 10 rather than 7 on purpose. Section numbers are item numbers here (§3.2 is a
> reference people have written in commits and reviews), so a new category takes the next
> free number instead of shifting the ones that exist.

_**[10.1](#101-a-site-level-role-distinct-from-an-event-role-p1-effort-m-risk-medium) is
shipped and stayed in place**, so the account described above now has a site role
(`none` / `operator`). The rest of the paragraph — no client record, no invitation that
survives a box with no mail server — is still true._

_Everything from 10.2 to 10.8 ships behind
[10.9](#109-one-product-with-site-administration-off-by-default-p1-effort-s-risk-low): one
product, with site administration switched off unless the box asks for it._

### 10.1 A site-level role, distinct from an event role (P1, effort M, risk: medium)

> **Shipped** in [#55](https://github.com/Irony42/EventSlide/pull/55). Kept here rather than moved to §9: the retrospective below is written against the item it argued, and the numbering never changes.

The foundation, and the item every other one waits on. An account needs to say what it may
do **on the box** — operate it, or merely own events on it — separately from what it may do
inside any given event. Two roles, not a permission matrix: an operator, and everyone else.

The risk is not writing the role, it is that authorization today reads "is this user the
event's owner". Every one of those checks has to keep meaning exactly what it means now
while a second, higher authority exists above it — and an operator who can accidentally
moderate a client's photographs is worse than one who cannot help at all. Ring-4 tests on
every admin route are the gate.

Migration matters here: the bootstrap account on an existing install becomes the operator,
and an install that never wanted any of this must behave exactly as it does today.

### 10.2 Clients as a record, not a convention (P1, effort M, risk: low)

> **Partly shipped**: the record itself, the events' side of it and, since G2-14, the operator's
> routes to it (`/api/site`, API.md §1). The `clients` and `client_members` tables (migration 008, with
> `events.client_id` and `events.opened_at`), the `Client` entity and its `ClientCeilings`,
> the `ClientRepository` port with its SQLite and in-memory adapters under one contract
> suite, and the use cases `createClient`, `renameClient`, `setClientCeilings`,
> `listClients` and `deleteEmptyClient` are built. **The operator's API calls them since G2-14**,
> behind `SITE_ADMIN` and `requireOperator` (§10.9): `POST /api/site/clients` opens a client and
> invites its owner, `PATCH /api/site/clients/:clientId` renames it and
> `PUT /api/site/clients/:clientId/ceilings` changes its ceilings; `deleteEmptyClient`, which only
> removes the husk of a failed provisioning, has no route. `setClientCeilings` and `renameClient`
> write their audit entries; see §10.8.
>
> **Events are attached to a client at creation** (G2-04 / P3-05). `createEvent` resolves the
> creator's client and writes `events.client_id`, fixed from then on; `EventRepository.createWithOwner`
> writes the event, the creator's owner membership and the client's `events_created_in_period`
> in one transaction, and compares the client's `max_events` (every status) and
> `max_events_per_period` (a counter that deleting an event never decrements) inside it.
> `EVENT_CREATION=anyAccount|clientMembers` decides who may create at all, and the host's
> dashboard `usedBytes` is now the same sum the upload paths enforce. The schema carries every
> ceiling the product will ever charge for, used or not, because a migration cannot be edited
> once it is on `main`.
>
> **The other ceilings are enforced on every write path** (G2-05 / P3-06, §10.5). The quota is
> clamped at creation and when judging an upload; `max_total_bytes` holds across a client's events
> in the same write transaction as the event's quota (photographs and clips alike, and the
> transcode worker); retention is clamped at creation — "for ever" becomes the ceiling — and an edit
> above it is refused; `clips_allowed` and `live_allowed` are enforced; `events.opened_at` is stamped on
> the first opening and bounds `closed → live` by `max_live_days`, with the schedule sweep closing an
> event whose window has run out; and the purge is the earliest of four deadlines with no `NULL`
> able to switch the others off, honouring a notice when a ceiling is lowered
> (`RETENTION_CAP_NOTICE_DAYS`). **Suspension has since shipped** (§10.7, [#164](https://github.com/Irony42/EventSlide/pull/164)). **Still to come**: the audit entry
> (`event.autoClosed`, not yet in the catalogue) and the mail when a window closes an event (§10.8, G2-07).

An event has an `ownerId`; a client is currently the pattern of one person owning several
events, which nothing enforces and nothing can query. Make it a thing: a client has a name,
a contact, zero or more events, and a lifecycle of its own.

The reason this is worth a table rather than a label: everything else in this category
needs a noun to hang off. Ceilings are per client. An invitation is to a client's event.
Suspension is of a client. Without it each of those grows its own ad-hoc grouping.

### 10.3 Invitations that survive a box with no mail server (P1, effort M, risk: medium)

> **Mostly shipped; the pages are not.** `Mailer` with `NullMailer` and an optional SMTP adapter
> (G2-07 / P3-08), and the account tokens with the credentials epoch, password reset and "sign out
> everywhere" (G2-08 / P3-09) are shipped. So are **invitations** (G2-09 / P3-10): the use cases
> `issueInvitation`, `previewInvitation`, `acceptInvitation` and `provisionClientOwner`, over
> migration 012 (`account_tokens.client_id` and `client_role`) and one port, `InvitationAcceptance`,
> whose adapter spends the link, creates the account and grants the role in a single transaction,
> reading what the link grants from the link and not from its caller; and their routes.
> `POST /api/events/:eventSlug/moderators` **invites by link** (3.0.0, a break: it no longer takes
> a temporary password or answers whether an account was created), and the invitee's two routes
> are `GET /api/invitations/:token` and `POST /api/invitations/:token/accept` (docs/API.md).
>
> **Self-service signup ([ADR 0018](adr/0018-self-service-signup.md), spec 31, off by default)**
> ends in this same invitation: a confirmed request is turned into a client and an invitation by
> `provisionClientOwner`, so the rules below hold for it unchanged.
>
> The rules they hold: **no `users` row exists before an invitation is accepted**, so nobody can
> make an account for an address ahead of its owner and choose a password for it — with one limit
> that the plan states and this does not hide: on a box with **no mail relay** the inviter holds the
> link and could accept it first, which creates the account with a password the inviter chose; such
> an account is never marked verified (`email_verified_at` is set only when the link came by mail),
> and nothing in this item ends that. A link is single-use and lives a week; an address that already
> has an account is never given a second one and is never attached by someone who only holds the
> link; one live link per address and place; five invitations an hour to one address, and thirty an
> hour from one account.
>
> **The page that opens the link** is G2-10 / P3-11, and it is in: `/invite/:token` shows what the
> link is for, takes a name and a password (or accepts as the account already signed in), and says
> one sentence for every dead link. Before it, accepting was an API call and every link a box
> mailed ended on the "not found" page, which is why 3.0.0 was not tagged ahead of it.
>
> **The operator guard is built** (G2-12 / P3-14, [ADR 0009](adr/0009-operator-cannot-grant-itself-access.md),
> [SECURITY.md §20](SECURITY.md)): the rules that stop the operator from using these invitations, and
> the password reset that goes with them, to become somebody's client. An operator's invitation into a
> client that has an event or a member waits for one of its owners (`POST /api/client/invitations/:id/approve`,
> mounted with `SITE_ADMIN=on`), and is judged again when it is spent; an operator's reset is mailed and
> never shown, `OPERATOR_RESET_LINKS=mailOnly` by default, with an opt-in for a box with no relay that
> needs another owner's approval. Each leaves a line in the audit log. **Shipped since (G2-14)**: the
> operator's routes that call them (`POST /api/site/clients/:clientId/invitations` and
> `POST /api/site/accounts/:userId/password-reset`) and the owner's approval of a reset request
> (`POST /api/client/password-resets/:requestId/approve`), so `copyLinkWithOwnerApproval` is usable end to
> end. **Not built**: the break-glass command, and the ownership transfer (P9-02).

The flow of 2.x — create the account, read the password aloud — is what this replaces: a
single-use, expiring, signed link that lets a client set their own password and lands them
on their event.

**The risk is the mail.** A self-hosted box in a photographer's office usually has no SMTP
credentials, and a product that silently requires them is a product that does not install.
So the link must be copyable from the console and work when pasted into whatever the
operator already uses to talk to their client — SMS, WhatsApp, a mail client on their own
laptop — with SMTP as the optional convenience rather than the mechanism. The HMAC token
work from the guest device token is the closest existing pattern.

Single-use and short-lived are not decoration: an invitation link is a password reset for
an account that does not exist yet.

### 10.4 The operator console (P1, effort M, risk: low)

> **Shipped in stages**: the read model it presents, the API that serves it, and (G2-15) the screens.
> `SiteOverview` (G2-11 / P3-12) lists every client with its ceilings and what it is using, one
> client's events, and every account — ids, statuses, dates and sizes, with a client's name and an
> account's address as the only free text, so the "shapes and sizes, not photographs" below is a
> property of the type rather than of the screen. It is held by a closed field vocabulary, a
> per-query list of the columns each statement reads, and a contract that plants content in every
> place it could come from and sweeps what comes out (SECURITY.md §18). `GET /api/auth/me` now
> reports `canOperateSite`, the one input the account menu will need. **Shipped since (G2-14)**: the operator
> API that serves it, `GET /api/site/clients`, `/clients/:clientId/events` and `/accounts` (API.md §1), with a
> response-side sweep that plants content in every place it is kept and reads every answer of every route
> (SECURITY.md §22). **Shipped since (G2-15)**: the console, `/admin/site` (SECURITY.md §23): the clients, one client with its
> ceilings and the reason for changing them, the end of its engagement, the accounts (a reset, switching one off, on or away) and the log, behind the same gate and one confirmation prompt.
> **Not built**: an event's expiry date, which would have the overview read
> `events.settings`, the host's whole configuration blob, to get at the retention it holds.

One screen the operator actually lives in: every client, their events, what state each is
in, disk used against its ceiling, when it expires. Today the answer to "how much of this
box is that wedding using" is a SQL query.

Deliberately _not_ a second moderation console. The operator sees shapes and sizes, not
photographs — which is also what keeps this screen out of the privacy posture in
[SECURITY.md](SECURITY.md).

### 10.5 Ceilings per client (P2, effort S, risk: low)

> **Shipped** in [#121](https://github.com/Irony42/EventSlide/pull/121) (G2-05, enforced on every write path), with the defaults for a new client in [#145](https://github.com/Irony42/EventSlide/pull/145) and the mandatory reason for a change in [#160](https://github.com/Irony42/EventSlide/pull/160). Kept here rather than moved to §9: the notes below record what each step added, and the numbering never changes.

The operator sets the maximum — byte quota, how many events, the longest retention the
client may choose — and the client works inside it. The per-event quota already exists and
is enforced on the upload path; this is the layer above it, and the honest reason for it is
that one client's 4K video habit should not fill the disk the other four weddings are on.

> **Enforced since G2-05 / P3-06**, on every path that writes to a client's event — creation,
> settings, going live, photo and clip upload, the transcode worker, the schedule sweep and the
> retention purge. The table, and the argument for each choice (one byte sum in the write
> transaction, the live window counted from the first opening, a purge that no `NULL` can disable),
> is in [SECURITY.md](SECURITY.md) §5; the wire contract is in [API.md](API.md) §2, §3 and §6.
>
> **Defaults for a new client (G2-18)**: seven optional settings, `NEW_CLIENT_*`, give a client the
> operator did not limit a starting set of ceilings (absent is none, so a box that sets none is
> unchanged; refused at boot with `SITE_ADMIN=off`, with a quota above `MAX_EVENT_QUOTA_BYTES`, or misspelt).
> `provisionClientOwner` applies them, `GET /api/site/client-defaults` shows them to the console, and
> the ceilings a client starts with are written to the audit log. **Shipped since (G2-14)**: a later change of
> ceilings carries a **mandatory reason**, `client.ceilingsChanged {before, after, reason}`, and
> `PUT /api/site/clients/:clientId/ceilings` answers `400` without one (see [SECURITY.md](SECURITY.md) §5 and §22).

### 10.6 Support access, with the audit trail that makes it acceptable (P2, effort M, risk: medium)

> **Not built.** There is no time-boxed "see what the client sees" access. What the operator has instead is the take-down of a photograph, a message or an event **by id, without viewing it** ([#275](https://github.com/Irony42/EventSlide/pull/275), [#277](https://github.com/Irony42/EventSlide/pull/277), [SECURITY.md](SECURITY.md)), which is audited and never shows the content.

A client will ring on the evening of their wedding and the operator will need to see what
they see. That capability is also the one most likely to become the incident: it is, by
construction, a way to look at someone's private photographs.

So it is built as the narrow version or not at all — time-boxed, announced in the client's
own interface rather than silent, and written to an append-only log the client can read.
"The operator can log in as the client" without those three is a feature that will be
regretted in public.

### 10.7 Suspension and handover (P2, effort S, risk: low)

> **Partly shipped**: suspension, resumption and offboarding in [#164](https://github.com/Irony42/EventSlide/pull/164), [#169](https://github.com/Irony42/EventSlide/pull/169), with the operator's screens in [#181](https://github.com/Irony42/EventSlide/pull/181), [#185](https://github.com/Irony42/EventSlide/pull/185); the operator can also delete a client at once with everything it holds ([#667](https://github.com/Irony42/EventSlide/pull/667)). **Handover of an event to another account is not built**: no use case or route moves an event's ownership.

An engagement ends: the client stops paying, or the event is over and they want their
album elsewhere. Suspension freezes an account without touching media; handover transfers
ownership of an event to another account; export-then-purge (§4.4) is the door out. The
three together are what let an operator stop a relationship without a database console.

> **Shipped (G2-14)**: suspension and its resumption, `POST /api/site/clients/:clientId/suspend` and
> `.../resume`, with the surfaces that obey it; the accounts' own acts (`disable`, `enable`, and `DELETE` for a
> GDPR erasure request); and **offboarding** (`POST /api/site/clients/:clientId/offboard`, finalised by the
> retention sweep), all described in docs/SECURITY.md §22. Still to come: **handover** of an event to another
> account, and erasing the media a moderator wrote.

### 10.8 An audit log of operator actions (P2, effort S, risk: low)

> **Partly shipped**: the log itself, and no way to read it yet. Migration 009 creates
> `audit_log` and the permanent `audit_prune_gate`, with triggers that refuse every `UPDATE`
> (but the `SET NULL` of a deleted account), every `DELETE` while the gate is shut, and an
> `INSERT OR REPLACE` over an existing row. The `AuditLog` port has a SQLite adapter and an
> in-memory fake under one contract suite, an entry cannot carry anything outside its action's
> declared allow-list of numbers, switches, instants and ids (no caption, name, address, slug or
> token), `subject_type` already admits `photo` (§5.4 shares this storage) and `access_request`,
> and `AUDIT_RETENTION_DAYS` (365 by default and at least) is honoured by the retention sweep
> through `pruneAuditLog`. `setClientCeilings` is the first writer, write-ahead (the entry is
> recorded before the client is saved): `client.ceilingsChanged {before, after, reason}`, and
> `client.periodReset {before, after}` when a renewal zeroes the period counter, and
> `provisionClientOwner` writes `client.created {ceilings}` (G2-18). **Shipped since (G2-16)**: the client-readable view, `GET /api/client/audit`, for an owner of the client.
> **Shipped since (G2-14)**: the operator's view, `GET /api/site/audit`; `client.renamed`, and
> `invitation.issued` for a provisioning's own invitation; and the one free-text detail the log holds, the
> operator's **reason** for a change of ceilings, with a kind and a bound of its own (SECURITY.md §22).
> **Built since this note was written** (checked 5 December 2026): entries for suspension, resumption, offboarding, finalisation, the erasure of a client, an account's switch-off, enabling and deletion, the take-down and restore of a photograph, a message or an event, and a growing list of host-side acts (replies, invitations, exports, signups); and `npm run purge` calls `pruneAuditLog`. **Not built**: a transaction shared with the act being recorded (an entry is written before the change, not in the same transaction).
> See [SECURITY.md §17](SECURITY.md).

Who created this client, who changed that ceiling, who used support access and when. Pairs
with the moderation audit log (§5.4) and shares its storage — the moment an account can act
on data it does not own, "what happened" stops being a question the git history can answer.

### 10.9 One product, with site administration off by default (P1, effort S, risk: low)

> **Partly shipped** in [#95](https://github.com/Irony42/EventSlide/pull/95): the
> `SITE_ADMIN` switch, the `/api/site` namespace gated by `requireOperator` and mounted
> only when on, migrations applied in both modes, and the ring-4 guards — the
> operator-scope sweep once per mode and the structural case that keeps every other
> router out of the namespace. **Also shipped since**, in G1-04 (the AGPL source offer):
> `features.siteAdmin` now exists on the instance-info endpoint, `GET /api/about` —
> derived from the same `config.siteAdmin` that decides whether `/api/site` is mounted, so
> the flag cannot disagree with the mount, and read by the SPA instead of probing a path
> that answers 401 in one mode and 404 in the other. **Refusing operator-only settings when
> off now exists, for the first setting that needs it**: `EVENT_CREATION=clientMembers` stops
> the boot (exit 78, naming the variable) unless `SITE_ADMIN=on` (G2-04 / P3-05); each later
> operator-only setting adds its own line to the same refinement in `env.ts`. The first slice
> of the ring-6 half has landed with it: CI runs `tenant-isolation.spec.ts` under both creation
> policies (the `chromium-client-members` Playwright project). The SPA's `/admin/site` routes read
> that flag since G2-15. **Still to come**, each with the item that gives it something to act
> on: the boot warning when clients exist and the mode is off; the remaining
> operator-only settings; and the rest of the ring-6 half — CI running rings 4 and 6 once per
> `SITE_ADMIN` mode.

Everything from 10.2 to 10.8 is for a box that serves other people. Most installs are not
that box: the person who installed EventSlide is the person whose wedding it is, and for
them a clients screen, a ceilings form and an operator console are noise. 10.1 promised
that "an install that never wanted any of this must behave exactly as it does today"; this
item is how that promise survives the rest of the category landing.

**`SITE_ADMIN=off|on`, `off` by default, parsed once in `env.ts`.** A configuration
switch — not a build flag, not a second image, not a second repository:

- **`off`** — no `/api/site/*` route is mounted, so each one answers exactly as an unknown
  route does (`apiNotFound`, same body) rather than 403: a box that never asked for this
  exposes no operator surface at all, not even a gate that refuses. That is not meant to
  hide whether a box is operated, which the public flag below states anyway. The SPA
  registers no `/admin/site` route, and there is no client space and no ceiling banner.
  The public instance-info endpoint reports `features.siteAdmin: false`, which is what
  the SPA reads. Existing journeys and visual baselines pass unchanged.
- **`on`** — the surfaces of 10.2 to 10.8 are mounted, behind `requireOperator`.

What the switch deliberately does **not** govern:

- **Migrations run in both modes.** One schema and one ledger for every install. The
  tables this category adds stay empty on a solo box, and turning the mode on later — or
  off and on again — loses nothing.
- **Ceilings are enforced from the data, not from the switch.** An event that belongs to a
  client keeps its ceilings when the mode is turned off: switching off hides the
  management, it never lifts a limit. Boot logs a warning when clients exist and the mode
  is off.
- **The general fixes this category forces ship to everyone.** Link invitations for
  moderators (10.3 retires the password read aloud), password reset, signing out every
  other session, `mustChangePassword` checked on the server, a box-wide bound on the
  `quotaBytes` a host may ask for. None of that is administration; it is the product being
  correct.
- **Configuration that only means something with an operator is refused when the mode is
  off** — restricting event creation to client members, for instance. Boot exits 78 and
  lists it, rather than silently ignoring a setting the operator believes is in force.

The switch is not a security boundary. Authorization stays `requireOperator`, and the
operator-scope sweep (`siteOperatorScope.test.ts`) and `tenant-isolation.spec.ts` run in
**both** modes; the switch only decides how much surface exists. CI runs rings 4 and 6
once per mode.

Rejected, and why:

- **A separate repository for this category.** Ceilings, clients and suspension live
  inside the core's transactions and authorization — `saveManyWithinLimits` on every
  upload path, `createEvent`, the `disabled_at` join in `sqliteMembershipRepository.ts` —
  so an outside package needs the core to grow a public extension API first, and every
  refactor after that becomes a compatibility question.
- **A second build or image.** It doubles CI and e2e, lets the two schemas drift apart so
  that moving a box from one to the other breaks its database, and saves nothing a lazy
  route does not already save.

### Deliberately out of scope for this category

- **Billing, invoicing and payment.** The operator's accounting lives in whatever they
  already use. A self-hosted photo wall that grows a payment processor has changed
  business, and the security surface arrives with it.
- **Public self-service signup without proof of address.** A registration form that
  creates an account for whoever types an address, with no confirmation, on a box at a
  photographer's office is an abuse inbox, and stays out of scope. What
  [ADR 0018](adr/0018-self-service-signup.md) allows, off by default (`SIGNUP=off`), is
  a **request** that proves its address by mail first and that becomes an account only
  through the existing invitation, after an operator's approval (`SIGNUP=review`) or, on
  a box whose operator chose it and while the disk has room, automatically (`SIGNUP=open`).
  Clients still arrive by invitation.
- **Multi-server and high availability.** One box, one operator. The day that is wrong is
  the day this is a different product, and it should be argued then rather than designed
  for now.

---

## 11. The feel of the thing — a liquid-glass interface (glass retired)

> **The glass material was retired on 30/10/2026 ([ADR 0012](adr/0012-retire-glass.md)).** Under the
> legibility rules a pane is 80 to 95 % opaque, which made it indistinguishable from the opaque surface
> (under 1.5 % of pixels differ), so the material, its host setting and its tokens are gone and every pane
> is `--surface-raised`. 11.2's motion and 11.3's wall budget stay, minus the glass rung; 11.4 will not be built.

Everything in this document so far is about what the product does. This category is about
what it feels like to use, which is not decoration: a guest decides in the first three
seconds whether this is a serious tool or a school project, and a host decides whether to
recommend it by how it looked on the wall in front of their friends.

The target is a **liquid-glass surface language** — translucent panes that pick up the
photograph behind them, depth from layering rather than from borders, motion that responds
to the hand — with a **wahou** on first sight and no cost to how obvious the thing is to
use. Those two are in tension, and where they conflict the guest wins: an interface that
impresses and then loses a photo is worse than the plain one it replaced.

_**[11.1](#111-a-glass-material-as-tokens-rather-than-as-css-sprinkled-per-component-p1-effort-m-risk-medium),
[11.2](#112-motion-that-answers-the-hand-p1-effort-m-risk-medium),
[11.3](#113-the-budget-that-keeps-it-usable-p1-effort-s-risk-low) and
[11.5](#115-a-switch-the-host-owns-p2-effort-s-risk-low) are shipped and stayed in place.**
[11.4](#114-something-behind-the-glass-p2-effort-m-risk-medium) is not built._

### 11.1 A glass material, as tokens rather than as CSS sprinkled per component (P1, effort M, risk: medium)

> **Retired 30/10/2026 ([ADR 0012](adr/0012-retire-glass.md)).** The material, its tokens (`--glass-*`) and the `sheet` that composed them are replaced by an opaque `--surface-raised` pane. The text below is the record of what was built.

> **Shipped** in [#32](https://github.com/Irony42/EventSlide/pull/32). Kept here rather than moved to §9: the retrospective below is written against the item it argued, and the numbering never changes.

Glass is a **material**, not an effect: a blur radius, a tint, a saturation lift, a hairline
border, an inner highlight and a shadow, which together make a pane read as a physical
sheet. Defined once in `tokens.css` as a set, applied by primitives, and refused everywhere
else — the repo already forbids a raw colour outside the tokens, and this is that rule
applied to a compound.

The reason it belongs in tokens rather than in twenty components: a glass pane whose blur
differs by four pixels from the one beside it reads as a mistake even to someone who cannot
say why. One definition is also the only way the performance budget below can be enforced
in one place.

Two properties the material has to carry from the start, because retrofitting them is what
makes redesigns fail:

- **Legibility over an unknown photograph.** A translucent pane sits on top of whatever a
  guest uploaded, which may be a white dress in full sun. The material needs a floor — a
  minimum tint opacity that guarantees the contrast the accessibility contract already
  requires, whatever is behind it. This is the same rule §2.2 states for a host's chosen
  hue, and the two interact: glass **over** a themed accent must still pass.
- **A no-blur fallback that is not ugly.** `backdrop-filter` is unavailable or disabled on
  some machines, and the budget below will switch it off on others. The fallback is an
  opaque token from the same family, not a transparent pane that becomes unreadable.

**Found while building the floor, and still open: `--surface-scrim` does not meet the bar
this product already published for it.** Measuring a translucent ground over a photograph
needed arithmetic `tokens.contrast.test.ts` did not have — every ratio it compared was
between two _declared_ colours — and pointing the new arithmetic at the existing palette
says that over a bright photograph the wall's caption scrim gives `--text-primary` 4.36:1
and `--text-secondary` 2.38:1, against `docs/DESIGN-SYSTEM.md` §8's "anything on the wall
≥ 7:1 regardless of size". Every wall caption sits on it. Raising the scrim changes what
the projector renders, so it is **a re-baseline with a human looking at every image** and
belongs with the wall work below, not in the change that defined the material. The number
is pinned by a test in the meantime, so it cannot quietly get worse.

**Closed under [11.3](#113-the-budget-that-keeps-it-usable-p1-effort-s-risk-low), at 0.83.**
The pin is gone with it: what stands in its place is not two numbers held in the direction
they were wrong in but §8's sentence swept over every ink the wall paints.

**Corrected under 11.2: one floor was one too few, and the correction is smaller than it
looks.** Deriving the tint from the worst possible backdrop and applying it everywhere held
most of this product — login, the dashboard, the create form, the settings page, the join
screen — to a number a white dress demands, on screens that never show a photograph. There
are now two floors: `0.95` over an unknown photograph, and `0.92` over our own ground, where
the backdrop is a colour this design system declares and the worst case is therefore
enumerable. Which one a surface gets is decided structurally — `app/glassBackdrop.test.ts` (deleted with the glass, ADR 0012)
walks the real import graph and refuses the translucent floor to any address that can reach
an `<img>`, a `<video>`, or a fill brighter than the backdrop that floor was derived
against.

**And the measurement is the interesting part, because it is small: three points of alpha,
5% of the backdrop against 8%.** The photograph was never what made the material opaque.
`--text-muted` clears 4.62:1 on `--surface-overlay` against a 4.5 target, so the palette has
about a tenth of a ratio point of headroom whatever is behind the pane; narrowing the
backdrop spends nearly all of it. A markedly more translucent tier needs an ink moved or a
pane's ink budget narrowed, which is a change with its own argument and nobody has made it.
The guard also found a case the obvious rule would have missed: `/admin/events/:slug` shows
no guest photograph and is on the strict floor anyway, because the join QR's plate is a
near-white `--text-primary` field.

### 11.2 Motion that answers the hand (P1, effort M, risk: medium)

> **Retired 30/10/2026 ([ADR 0012](adr/0012-retire-glass.md)).** The motion work stands. The translucent tint floors and `app/glassBackdrop.ts` it introduced are gone with the glass; panes are opaque on every address.

> **Shipped** in [#48](https://github.com/Irony42/EventSlide/pull/48). Kept here rather than moved to §9: the retrospective below is written against the item it argued, and the numbering never changes.

The animation work is not "add transitions". It is: what does the interface do when a guest
presses a button, when a photo arrives on a moderator's queue over SSE, when the wall
changes slide, when an upload fails? Each of those is a moment where motion carries meaning
— the state changed, and here is where it came from — and everything else is where motion
is noise.

`docs/DESIGN-SYSTEM.md` §7 already has a motion scale. This extends it rather than
replacing it, and inherits its non-negotiable: **`prefers-reduced-motion` is a health
requirement, not a taste setting.** Under it, every decision must remain reachable and every
state change legible. The phone moderation console already proves this can be done — the
card stops travelling and the swipe still decides.

The specific trap, learned here: the wall now runs Ken Burns over a playing `<video>`, and
adding a blurred pane over that means the compositor is scaling, decoding and blurring at
once. Animate `transform` and `opacity` only, never layout properties, and treat
`will-change` as a scarce resource rather than a default.

**Done, and the list of what was left still is longer than the list of what moves.** Two
moments gained motion: a photo arriving on the moderation queue over SSE, where the one new
tile fades and rises and nothing else on the list does; and an upload failing, where the
row's border goes to `--danger` and the sentence saying why rises as it mounts. Two already
had their answer and were not touched: a guest pressing a button, and the wall changing
slide. What was deliberately left still, with the reason, is the table in
`docs/DESIGN-SYSTEM.md` §7 — the guest's own uploads list above all, because it scrolls
_under_ the glass composer and a thumbnail travelling behind a blurred pane is a backdrop
re-filtered every frame, on the one machine that is also encoding a photograph.

Two corrections came out of it. **§7's rule as written was broken by the design system's own
`Button`**, which has transitioned `background-color` since 2.0: the reason the rule gives
is layout, and a colour is not a layout, so the budget is now three tiers — compositor,
paint, layout — and the layout tier is empty and mechanically enforced. And
`prefers-reduced-motion` is now answered per animation out of a closed set of three answers,
with `motion.budget.test.ts` failing on any animation that gives none — which is how the
health requirement stops depending on whoever reviews the diff.

### 11.3 The budget that keeps it usable (P1, effort S, risk: low)

> **Retired 30/10/2026 ([ADR 0012](adr/0012-retire-glass.md)).** The ladder is now `ken-burns`, then `crossfade`, and only the wall measures: the `glass` rung and the guest/host interaction budget (`useInteractionBudget`) are removed, and the wall starts at level 0.

> **Shipped** in [#58](https://github.com/Irony42/EventSlide/pull/58). Kept here rather than moved to §9: the retrospective below is written against the item it argued, and the numbering never changes.

The item that makes the other two safe, and the one most likely to be skipped. A redesign
of this kind is judged on two machines nobody develops on:

- **A venue mini-PC driving a projector for eight hours.** The wall must hold its frame
  rate through a crossfade with a clip playing. If glass costs frames there, the wall gets
  the opaque fallback and the guest surfaces keep the blur — that is an acceptable outcome,
  decided in advance rather than discovered at a wedding.
- **A mid-range Android phone on saturated wifi, mid-upload.** Blur is GPU work competing
  with an encode and a request. The upload screen staying responsive outranks how it looks.

So this item is: a measured frame-rate floor on the wall, a first-interaction budget on the
guest surface, both asserted rather than asserted-about — and a written rule for what is
switched off first when a device cannot afford it.

The visual regression baselines will move, deliberately and all at once. That is a
re-baseline with a human looking at every image, not a `--update-snapshots` in a hurry: the
suite exists because a wall regression is invisible in a diff.

**Done, and the honest version of "asserted" turned out to be that the machine asserts it.**
A frame-rate floor taken on a CI runner is a number about the runner, so the floor ships
instead of being checked: the wall reads the interval between its own paints, judges windows
of ninety of them on how many frames a second they add up to, and gives something up when
two in a row fall under 24. That floor is the third rule that was tried — a dropped-frame
count and a delivered-frame share were both measured against real walls first, and neither
could separate a healthy wall on a loaded machine from a wall in trouble. The rule for _what_
it gives up is a list —
`design-system/budget.ts` — with one entry per cost in the order they go: **glass (retired, ADR 0012), then Ken
Burns, then the crossfade**, one ladder for every surface, with the room starting one rung
down because it can never afford the first. The guest's half is not a frame rate at all: an
upload screen is still between taps, so what is measured there is how long the interface
takes to answer a thumb, against Interaction to Next Paint's published 200 ms. Both feed one
reducer that needs two consecutive bad verdicts, because one is a decode.

What makes that safe enough to do automatically is that **no rung is a new rendering**. Each
lands exactly where `prefers-reduced-motion` and the capability fallbacks already land, both
of which have committed baselines. A preference and an exhausted mini-PC arrive at the same
screen for different reasons.

**And `--surface-scrim`, 11.1's open finding, is closed at 0.83** — the lowest alpha at which
every ink the wall paints clears §8's 7:1 over pure white, with 0.82 failing. `Dialog`'s
backdrop, which had borrowed the same token to dim a page it writes nothing on, moved to
`--surface-dim` and kept 0.55.

**The baselines did not move, and that was the finding rather than the relief.** All eleven
are pixel-identical, because `aPhoto` derives its colour from its label and every colour it
happened to draw came out dark — where 55% black and 83% black are the same picture. The one
suite whose job is to make a wall change visible to a human could not see this one. There is
a twelfth baseline now, of a caption over a photograph at the top of the sRGB gamut, which is
the backdrop the alpha is derived against.

### 11.4 Something behind the glass (P2, effort M, risk: medium)

> **Retired 30/10/2026 ([ADR 0012](adr/0012-retire-glass.md)).** Will not be built: there is no glass to put something behind.

Photograph the product with and without everything above and four surfaces come back
**pixel-identical**: the join screen, the phone moderation console, login, the dashboard. The
wall moves 0.04%. The guest's upload screen moves the most, and even there the difference is
mostly the composer becoming a pane and pushing the content down. The redesign is real — the
motion, the budget, the material — and almost none of it is legible in a still.

The reason is arithmetic rather than taste. **A pane is 92–95% opaque** (`--glass-tint-ground`
0.92, `--glass-tint-photo` 0.95), so whatever sits behind it comes through at five to eight
percent. Glass over a flat ground shows nothing because there is nothing to show; glass over a
photograph shows five percent of a photograph.

So the tempting version of this item — let a host upload a background image, or ship one per
event template — is the **second** half of it, and on its own it makes the product worse:

- A host's own photograph is by definition an unknown backdrop, so every surface that can
  reach it goes to the strict floor. `app/glassBackdrop.test.ts` (deleted with the glass, ADR 0012) already enforces exactly
  this, and it is right to. Uploading a background makes the panes **more** opaque, not the
  glass more visible.
- A background we ship has an enumerable worst case, which is what a lower floor needs. It can
  be measured once, per theme, and the floor argued per image rather than against the whole
  sRGB gamut.

**The first half is buying the headroom.** §11.1 measured it and left it: `--text-muted`
clears 4.62:1 on `--surface-overlay` against a 4.5 target, so the palette holds about a tenth
of a ratio point whatever is behind the pane, and the three points of alpha between the two
floors spend nearly all of it. A markedly more translucent tier needs an ink moved, or a
pane's ink budget narrowed — deciding that a glass pane may not carry `--text-muted` at all,
for instance. That is a change with its own argument, and nobody has made it. Until somebody
does, a richer backdrop buys five percent of a prettier picture.

In order, then: narrow what a glass pane may carry and re-derive the floors from that;
then curated backgrounds per event template (§3.5 already ships the templates and §2.2 the
accent hue, so this is a field on a concept that exists, not a new one); then a host's own
image last, behind the strict floor, documented as costing translucency everywhere rather
than sold as the feature that delivers it.

One thing this finally makes load-bearing: a full-screen image under blurred panes on a
mid-range phone mid-upload is the exact load §11.3's ladder was built for and has never
actually met. Expect the shed order to earn its keep here, and expect the first honest
measurement of it to come from this item rather than from a synthetic throttle.

### 11.5 A switch the host owns (P2, effort S, risk: low)

> **Retired 30/10/2026 ([ADR 0012](adr/0012-retire-glass.md)).** The `material` theme field and the "Matière des panneaux" setting are removed. The API still accepts and ignores `material` for tabs left open across the deploy, and stored values are ignored.

> **Shipped** in [#61](https://github.com/Irony42/EventSlide/pull/61). Kept here rather than moved to §9: the retrospective below is written against the item it argued, and the numbering never changes.

The other answer to what [11.4](#114-something-behind-the-glass-p2-effort-m-risk-medium)
measured. That item asks how to make the material more visible; this one accepts that some
hosts will not want it visible at all, and gives them the switch rather than an argument.
Some couples want the effect, some want the plainer surface, and a venue's machine in a
bright room may simply read better without one.

It belongs to the **event** and not to the device, and that is the whole of the design.
A device already has three answers of its own — `@supports`, `prefers-reduced-transparency`,
and 11.3's measured budget — and every one of them is about what a machine can do or what
its owner asked it for. None can answer "what should my evening look like", which is a
decision about the room rather than about the hardware in it: two phones at the same table
must not disagree about how the product looks.

**What makes it cheap is that the no-glass rendering already exists and has already been
reviewed.** `--glass-opaque` _is_ `--surface-raised`, and three paths already arrive there.
So this is the preference and its plumbing — a field on the theme §2.2 already stores,
beside the accent hue, the font pairing and the frame style — and not a second look. A
branch that writes new CSS for how a pane appears without glass has taken a wrong turn.

The one thing it does need decided in advance is **who wins when three answers disagree**,
and it is two sentences: the budget outranks a host who asked for glass, because holding a
frame rate in front of a hundred people is a health answer and not a taste one; and a host's
"off" is final, because degradation here is one-way and a wall that oscillates is worse than
one that is plainly simpler.

**Done. Both halves of that precedence are a failing test rather than a paragraph**, which
is what the 55-mutation audit says a rule of this shape needs: dropping the host's answer
reds 12 cases, and letting it overrule the budget reds 27 including the wall's own floor.
They collapse into one sentence — _every answer may take the material away and none may give
it back_ — so the shell carries the machine's verdict, the themed surface below it carries
the host's, and the only value that surface may declare is the opaque one. A type whose sole
value is `'opaque'` is what stops the tidy-looking edit that would put a blur back on a
projector. The field is `material: 'glass' | 'plain'`, and the change touches no CSS file
at all — a test now fails if one is added, which is the wrong turn the paragraph above
warned about, made mechanical.

**And the honest size of it, because 11.4 is next door.** A pane is opaque to 92–95%, so the
switch changes the five to eight per cent that showed through, plus the blur and the
saturation over it. Today it is visible on exactly one pane — the guest's upload composer —
because the other pane wearing the material is on the host's console, which §2.2 does not
theme, and the wall gave the material up before any of this. The settings form says so in
its own hint rather than letting a host discover it. Nothing about that makes the switch
wrong; it makes the claim it advertises a small one, and the form should not advertise a
large one.

No migration. `settings` is an opaque JSON column, the absent-key answer and the default
answer coincide — `glass` is what every stored theme has been rendering all along — so a
backfill would rewrite every row of every album to write a value those rows already behave
as. That also closes the trap `allowClips` recorded: absent and chosen never have to be told
apart here, so there is no one-way door.

### What this is not

- **Not a component rewrite.** The primitive catalogue and the token architecture are the
  reason this is affordable at all; a redesign that discards them buys a fresh set of the
  bugs they already fixed.
- **Not motion on everything.** A list that animates every row on every render is slower to
  read, and a moderator working a queue at 23:00 is reading, not admiring.
- **Not a reason to touch the guest's critical path.** Join, pick, send. If any of the three
  gets a frame slower or a tap longer, the change is wrong however good it looks.

## 12. Built from specifications, with no item above

> Numbered 12 rather than slotted in, on the rule §10 states: a section number is an item
> number, so a new category takes the next free one. Everything here is **built**; the
> "unbuilt without a Shipped line" rule of the opening note does not apply to it, and the list is not exhaustive.

From about the 3.5 release the work stopped coming from this document and came from numbered
specifications written for the maintainer (spec 01 and the others are in French and live outside this
repository). Some of those became items above after the fact (spec 01 is [2.4](#24-guestbook-messages-p2-effort-s-risk-low),
spec 02 is [2.10](#210-printable-table-cards-and-poster-p3-effort-m-risk-low), spec 08 is
[2.5](#25-highlights-reel-p2-effort-m-risk-low), spec 21 is [2.8](#28-schedule-overlays-p3-effort-s-risk-low),
spec 22 is [4.4](#44-export-then-purge-p2-effort-s-risk-low), spec 23 is [2.12](#212-disposable-camera-p2-effort-l-risk-medium),
spec 24 is [4.5](#45-saving-from-the-feed-p1-effort-m-risk-medium), spec 25 is
[2.11](#211-voice-message-in-the-guestbook-p2-effort-l-risk-medium), spec 26 is [4.3](#43-photo-book-export-p3-effort-l-risk-medium)).
The rest were never argued here; those found are listed (not every number between 05 and 29 appears, and a number missing here is not a claim that it is unbuilt), so that this document stops implying they do not exist. They are
listed by specification number, with the pull requests that built them. The reasoning is in each spec, in
[docs/adr/](adr/) where there is one, and in [CHANGELOG.md](../CHANGELOG.md).

### 12.1 Specifications 30 to 43 (November and December 2026)

| Spec | What it is (audience)                                                                                                                                                                                                                                                                                                      | Pull requests                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | State                          |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| 30   | **Guest replies (RSVP)**: a guest answers "Will you be there?" on the invitation page; the host reads figures, a table, a caterer panel, households with personal links, several moments, limited places with a waiting list, Web Push. [ADR 0017](adr/0017-guest-rsvps.md), migrations 036 to 040                         | [#537](https://github.com/Irony42/EventSlide/pull/537), [#538](https://github.com/Irony42/EventSlide/pull/538), [#539](https://github.com/Irony42/EventSlide/pull/539), [#540](https://github.com/Irony42/EventSlide/pull/540), [#541](https://github.com/Irony42/EventSlide/pull/541), [#542](https://github.com/Irony42/EventSlide/pull/542), [#543](https://github.com/Irony42/EventSlide/pull/543), [#545](https://github.com/Irony42/EventSlide/pull/545), [#546](https://github.com/Irony42/EventSlide/pull/546), [#547](https://github.com/Irony42/EventSlide/pull/547), [#548](https://github.com/Irony42/EventSlide/pull/548), [#549](https://github.com/Irony42/EventSlide/pull/549), [#550](https://github.com/Irony42/EventSlide/pull/550), [#551](https://github.com/Irony42/EventSlide/pull/551), [#552](https://github.com/Irony42/EventSlide/pull/552), [#553](https://github.com/Irony42/EventSlide/pull/553), [#554](https://github.com/Irony42/EventSlide/pull/554), then [#556](https://github.com/Irony42/EventSlide/pull/556), [#572](https://github.com/Irony42/EventSlide/pull/572)                                                                                                                                                                                         | 3.18.0                         |
| 31   | **Self-service signup**: `SIGNUP=off\|review\|open`, a request that proves its address by mail, then an account through the existing invitation. [ADR 0018](adr/0018-self-service-signup.md), migration 041                                                                                                                | [#575](https://github.com/Irony42/EventSlide/pull/575), [#578](https://github.com/Irony42/EventSlide/pull/578), [#581](https://github.com/Irony42/EventSlide/pull/581), [#580](https://github.com/Irony42/EventSlide/pull/580), [#576](https://github.com/Irony42/EventSlide/pull/576), [#577](https://github.com/Irony42/EventSlide/pull/577), [#579](https://github.com/Irony42/EventSlide/pull/579), [#582](https://github.com/Irony42/EventSlide/pull/582), then [#595](https://github.com/Irony42/EventSlide/pull/595) and [#663](https://github.com/Irony42/EventSlide/pull/663) (the disk guard)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 3.19.0, disk-guard fixes after |
| 32   | **Mails to the host**: owners are told by mail what they would otherwise have to look at (security changes, the warning before replies are erased, reminders, the daily summary, a finished archive or book, the end of an event). Never a guest's text. [ADR 0019](adr/0019-host-mail-notices.md), migrations 042 and 043 | [#583](https://github.com/Irony42/EventSlide/pull/583), [#584](https://github.com/Irony42/EventSlide/pull/584), [#586](https://github.com/Irony42/EventSlide/pull/586), [#588](https://github.com/Irony42/EventSlide/pull/588), [#589](https://github.com/Irony42/EventSlide/pull/589), [#591](https://github.com/Irony42/EventSlide/pull/591), [#592](https://github.com/Irony42/EventSlide/pull/592), [#593](https://github.com/Irony42/EventSlide/pull/593), [#594](https://github.com/Irony42/EventSlide/pull/594)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 3.19.0 and 3.20.0              |
| 33   | **Practical information on the invitation**: a programme per moment, up to six information blocks, an address shown only to guests who reply. [ADR 0020](adr/0020-invitation-practical-info.md), migration 044                                                                                                             | [#598](https://github.com/Irony42/EventSlide/pull/598), [#599](https://github.com/Irony42/EventSlide/pull/599), with the invitation's new look [#597](https://github.com/Irony42/EventSlide/pull/597)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 3.21.0                         |
| 37   | **Signup in one mail**: the confirmation page opens the account and takes the password. [ADR 0021](adr/0021-signup-in-one-mail.md)                                                                                                                                                                                         | [#601](https://github.com/Irony42/EventSlide/pull/601), [#603](https://github.com/Irony42/EventSlide/pull/603)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 3.21.0                         |
| 38   | **Preparation checklist and "Test my event"**: a draft event's checklist ticked from what the box knows, and a dress rehearsal with a one-time QR code. [ADR 0022](adr/0022-preparation-checklist-and-rehearsal.md), migration 045                                                                                         | [#600](https://github.com/Irony42/EventSlide/pull/600), [#606](https://github.com/Irony42/EventSlide/pull/606), [#607](https://github.com/Irony42/EventSlide/pull/607), [#608](https://github.com/Irony42/EventSlide/pull/608)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 3.21.0                         |
| 39   | **Remove from the screen in one touch**: the last four photographs on the wall with a Remove button and ten seconds to undo, on the event page, the phone console and the wall (X and Z)                                                                                                                                   | [#602](https://github.com/Irony42/EventSlide/pull/602), [#604](https://github.com/Irony42/EventSlide/pull/604), [#605](https://github.com/Irony42/EventSlide/pull/605)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 3.21.0                         |
| 40   | **Wall remote**: pause, a featured photograph, hide the join card, cut an announcement, from a phone; the wall's state is held by the server, with a count of open screens. [ADR 0023](adr/0023-wall-state-held-by-the-server.md), migration 046                                                                           | [#615](https://github.com/Irony42/EventSlide/pull/615), [#616](https://github.com/Irony42/EventSlide/pull/616), [#617](https://github.com/Irony42/EventSlide/pull/617), [#618](https://github.com/Irony42/EventSlide/pull/618), [#619](https://github.com/Irony42/EventSlide/pull/619)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | unreleased (after 3.21.2)      |
| 41   | **"Préparer" as the whole list**, a short card on the home page, a menu count, and the guided tour readable on a phone. Migration 047                                                                                                                                                                                      | [#622](https://github.com/Irony42/EventSlide/pull/622), [#623](https://github.com/Irony42/EventSlide/pull/623), [#626](https://github.com/Irony42/EventSlide/pull/626), [#627](https://github.com/Irony42/EventSlide/pull/627)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | unreleased                     |
| 42   | **The carton everywhere**: the invitation's typographic vocabulary (kicker between rules, diamond, medallion, seal, stub) on the arrival, the upload page, the feed, the shared album, the wall and the host's event header; the font follows the ambiance. [ADR 0024](adr/0024-the-carton-a-shared-vocabulary.md)         | [#624](https://github.com/Irony42/EventSlide/pull/624), [#625](https://github.com/Irony42/EventSlide/pull/625), [#628](https://github.com/Irony42/EventSlide/pull/628), [#629](https://github.com/Irony42/EventSlide/pull/629), [#630](https://github.com/Irony42/EventSlide/pull/630), [#631](https://github.com/Irony42/EventSlide/pull/631), [#632](https://github.com/Irony42/EventSlide/pull/632), [#638](https://github.com/Irony42/EventSlide/pull/638), then the audit fixes [#640](https://github.com/Irony42/EventSlide/pull/640), [#641](https://github.com/Irony42/EventSlide/pull/641), [#642](https://github.com/Irony42/EventSlide/pull/642), [#643](https://github.com/Irony42/EventSlide/pull/643), [#644](https://github.com/Irony42/EventSlide/pull/644), [#645](https://github.com/Irony42/EventSlide/pull/645), [#646](https://github.com/Irony42/EventSlide/pull/646), [#647](https://github.com/Irony42/EventSlide/pull/647), [#648](https://github.com/Irony42/EventSlide/pull/648), [#649](https://github.com/Irony42/EventSlide/pull/649), [#651](https://github.com/Irony42/EventSlide/pull/651), [#652](https://github.com/Irony42/EventSlide/pull/652), [#653](https://github.com/Irony42/EventSlide/pull/653), [#654](https://github.com/Irony42/EventSlide/pull/654) | unreleased                     |
| 43   | **Hosts' feedback after the party**: an evening is "finished" when it has lived and then gone quiet; the host is asked, may withdraw, and may agree to a translated quote on the site. [ADR 0025](adr/0025-host-feedback.md), migration 049                                                                                | [#671](https://github.com/Irony42/EventSlide/pull/671)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | unreleased                     |

Specifications 34 to 36 are about the marketing site (`eventslide-site`), not this repository.

### 12.2 Some of specifications 05 to 29 that have no item above

| Spec       | What it is (audience)                                                                                                                                                          | Pull requests                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 05         | **Event statistics**: figures derived for the host, and the after-party counters (album openings, ZIPs launched)                                                               | [#294](https://github.com/Irony42/EventSlide/pull/294), [#297](https://github.com/Irony42/EventSlide/pull/297), and [#488](https://github.com/Irony42/EventSlide/pull/488) for the guest saves                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 09         | **Mixed wall**: alternating the wall layout with one large photograph, with a phase rule                                                                                       | [#326](https://github.com/Irony42/EventSlide/pull/326), [#327](https://github.com/Irony42/EventSlide/pull/327), [#333](https://github.com/Irony42/EventSlide/pull/333), [#339](https://github.com/Irony42/EventSlide/pull/339)                                                                                                                                                                                                                                                                                                                                                                                                         |
| 10, 18     | **Timed photo challenge**, then a challenge with its own text and answers (guest phone, wall banner, console panel)                                                            | [#316](https://github.com/Irony42/EventSlide/pull/316), [#324](https://github.com/Irony42/EventSlide/pull/324), [#329](https://github.com/Irony42/EventSlide/pull/329), [#334](https://github.com/Irony42/EventSlide/pull/334), [#338](https://github.com/Irony42/EventSlide/pull/338), then [#363](https://github.com/Irony42/EventSlide/pull/363), [#364](https://github.com/Irony42/EventSlide/pull/364), [#366](https://github.com/Irony42/EventSlide/pull/366)                                                                                                                                                                    |
| 11         | **Souvenir counter and new-photo signal** on the wall                                                                                                                          | [#323](https://github.com/Irony42/EventSlide/pull/323), [#325](https://github.com/Irony42/EventSlide/pull/325), [#328](https://github.com/Irony42/EventSlide/pull/328), [#336](https://github.com/Irony42/EventSlide/pull/336)                                                                                                                                                                                                                                                                                                                                                                                                         |
| 12         | **A sound for each new photo** (synthesised, CC0), with its settings                                                                                                           | [#330](https://github.com/Irony42/EventSlide/pull/330), [#331](https://github.com/Irony42/EventSlide/pull/331), [#332](https://github.com/Irony42/EventSlide/pull/332), [#335](https://github.com/Irony42/EventSlide/pull/335), [#341](https://github.com/Irony42/EventSlide/pull/341)                                                                                                                                                                                                                                                                                                                                                 |
| 13, 14, 17 | **Wall settings from the wall itself**: an owner's drawer, layout, rhythm, switches, the QR card's size and corner                                                             | [#315](https://github.com/Irony42/EventSlide/pull/315), [#317](https://github.com/Irony42/EventSlide/pull/317), [#318](https://github.com/Irony42/EventSlide/pull/318), [#320](https://github.com/Irony42/EventSlide/pull/320), [#322](https://github.com/Irony42/EventSlide/pull/322), [#319](https://github.com/Irony42/EventSlide/pull/319), [#321](https://github.com/Irony42/EventSlide/pull/321), [#340](https://github.com/Irony42/EventSlide/pull/340), [#346](https://github.com/Irony42/EventSlide/pull/346), [#348](https://github.com/Irony42/EventSlide/pull/348), [#353](https://github.com/Irony42/EventSlide/pull/353) |
| 16         | **Trimming a too-long video** on the phone before sending it                                                                                                                   | [#347](https://github.com/Irony42/EventSlide/pull/347), [#349](https://github.com/Irony42/EventSlide/pull/349), [#351](https://github.com/Irony42/EventSlide/pull/351), [#354](https://github.com/Irony42/EventSlide/pull/354), [#374](https://github.com/Irony42/EventSlide/pull/374)                                                                                                                                                                                                                                                                                                                                                 |
| 19         | **Collapsible guest upload pane** (guest phone), folding only from its chevron                                                                                                 | [#365](https://github.com/Irony42/EventSlide/pull/365), [#373](https://github.com/Irony42/EventSlide/pull/373)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 27         | **A Telegram group can send its photos** ([ADR 0015](adr/0015-messaging-channels.md), [TELEGRAM.md](TELEGRAM.md))                                                              | [#508](https://github.com/Irony42/EventSlide/pull/508), [#509](https://github.com/Irony42/EventSlide/pull/509), [#511](https://github.com/Irony42/EventSlide/pull/511), [#512](https://github.com/Irony42/EventSlide/pull/512), [#514](https://github.com/Irony42/EventSlide/pull/514), [#515](https://github.com/Irony42/EventSlide/pull/515)                                                                                                                                                                                                                                                                                         |
| 29         | **Guest invitations**: a public invitation page per event, a host page with a card, a printed version, a share image and an e-mail ([ADR 0016](adr/0016-guest-invitations.md)) | [#521](https://github.com/Irony42/EventSlide/pull/521), [#522](https://github.com/Irony42/EventSlide/pull/522), [#523](https://github.com/Irony42/EventSlide/pull/523), [#524](https://github.com/Irony42/EventSlide/pull/524), [#525](https://github.com/Irony42/EventSlide/pull/525), [#526](https://github.com/Irony42/EventSlide/pull/526), [#527](https://github.com/Irony42/EventSlide/pull/527), [#529](https://github.com/Irony42/EventSlide/pull/529), [#557](https://github.com/Irony42/EventSlide/pull/557) (card first)                                                                                                    |

### 12.3 Smaller changes worth knowing about

- **Ambiances**: five photographic looks, the Guinguette as the default for a while, and a host's own ("Sur mesure", [ADR 0010](adr/0010-event-ambiances.md), [ADR 0011](adr/0011-custom-ambiance.md)): [#254](https://github.com/Irony42/EventSlide/pull/254), [#255](https://github.com/Irony42/EventSlide/pull/255), [#256](https://github.com/Irony42/EventSlide/pull/256), [#257](https://github.com/Irony42/EventSlide/pull/257), [#259](https://github.com/Irony42/EventSlide/pull/259); the glass material they replaced is retired ([11](#11-the-feel-of-the-thing--a-liquid-glass-interface-glass-retired), [#272](https://github.com/Irony42/EventSlide/pull/272)).
- **A moderator can delete a photograph for good**, file included, from the console and from the phone console ([#665](https://github.com/Irony42/EventSlide/pull/665), [#666](https://github.com/Irony42/EventSlide/pull/666)); **the operator can delete a client at once** with everything it holds ([#667](https://github.com/Irony42/EventSlide/pull/667)). Unreleased.
- **The guest's send buttons wear a seal**, only on the way in ([#661](https://github.com/Irony42/EventSlide/pull/661), [#669](https://github.com/Irony42/EventSlide/pull/669)), and the caption sits beside the send button with videos going through the photo pickers ([#670](https://github.com/Irony42/EventSlide/pull/670)). Unreleased.

---

## 7. Deliberate non-goals

Saying no is what keeps the rest coherent.

| Not building                        | Why                                                                                                                                                                                                                                                                 |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A hosted SaaS with billing**      | Not in this repository. The maintainer runs a free instance of the published image, `SITE_ADMIN=on`, unmodified and unbridled (see [ADR 0007](adr/0007-agpl-and-hosted-instance.md)). Self-hosting stays the way the photos never leave the host's machine.         |
| **Native mobile apps**              | The guest surface must work in the browser that opened the QR code. An app store download is a hard stop at the moment a guest is deciding whether to bother.                                                                                                       |
| **Cloud AI moderation**             | Sending guests' photographs to a third party to be scored contradicts the privacy posture. On-device only (§3.2).                                                                                                                                                   |
| **Face recognition by default**     | Biometric processing of people who never agreed to it. Opt-in, per event, on-device, off unless a host deliberately turns it on — or not at all.                                                                                                                    |
| **Social features between guests**  | Comments, follows, direct messages. This is a photo wall for one evening, not a network. Reactions are the ceiling.                                                                                                                                                 |
| **Music on the wall**               | Licensing is a minefield and the room already has music.                                                                                                                                                                                                            |
| **A public write API or webhooks**  | Every additional public write surface is another thing to rate-limit and authorize. Not without a concrete integration asking for it.                                                                                                                               |
| **GraphQL**                         | Thirty endpoints and one client. It would add a schema layer and remove nothing.                                                                                                                                                                                    |
| **Infinite retention as a default** | Keeping photographs of other people's families forever, by default, is not a neutral choice.                                                                                                                                                                        |
| **A print station**                 | Printer drivers are a support burden that lands on whoever set the box up, at the one moment they cannot debug anything. The physical print is what photobooth rental companies already sell; the wall and the gallery are what this product does that they do not. |
| **A photobooth mode**               | A tablet on a stand with a countdown is a second capture surface to maintain, and its value was mostly as a feeder for the print station above. Guests already carry a better camera than the tablet.                                                               |

---

## 8. If only three things get built

1. **Offline upload queue** (§9.1, shipped) — the difference between photos arriving and
   photos being lost to a saturated access point. Everything else assumes the upload
   works.
2. **Photo missions** (§2.1, shipped) — the cheapest large increase in how much guests
   participate, and it changes the wall from a screensaver into something the room is
   part of.
3. **Shared gallery link** (§4.1, shipped) — answers the question every host is asked the next
   morning, and the reason they recommend the tool to the next person.

---

## 9. Done

What has shipped, with the change that did it. Kept in full rather than summarised: the
reasoning that justified each one is the part worth re-reading when the next item looks
similar.

### 9.1 Offline upload queue

_Shipped in [#10](https://github.com/Irony42/EventSlide/pull/10)._

A service worker plus IndexedDB: a photo selected with no usable connection is stored on
the device and sent when connectivity returns, with the Background Sync API where
available and a foreground retry everywhere else.

It was described here as "the single most valuable thing left to build", for a reason
that has not changed: venue Wi-Fi at a hundred-guest event is not "sometimes slow", it is
_saturated between 19:00 and 23:00_ — exactly the window when photos are taken. What
existed before was a retry button, which only helps a guest still looking at their phone.
The photo now arrives whether or not they are.

What landed:

- **An outbox behind a port** (`web/src/lib/offline/`). One IndexedDB adapter, one
  in-memory fallback, one shared contract suite run against both — the same arrangement
  `src/application/ports/` uses server-side. The fallback is not a test double: Firefox
  in private browsing rejects the database outright, and those guests still get a queue
  that survives a dropped connection for the length of the tab.
- **Bytes, not Blobs.** IndexedDB is specified to store a `Blob`, and WebKit has a long
  history of losing one. WebKit on a phone is the browser the largest share of guests
  actually use, so entries hold an `ArrayBuffer` and the `File` is rebuilt at send time.
- **One drain, two runtimes.** `drainOutbox` takes a store and a sender, so the page
  (through the ordinary transport) and the worker (through bare `fetch`) share one set of
  rules: one claim, one backoff, one expiry.
- **A kill switch with teeth.** `?offline=off` does not merely stop new work — it
  unregisters the worker and deletes the stored photos on the next page load. A switch
  that only stopped new installations would leave a bad build running on precisely the
  phones it was breaking.
- **Its own Playwright project**, `chromium-offline`, which cuts the network out from
  under a live page rather than stubbing a route.

Three defects the tests caught before anyone else could, all worth recording because
each is the kind that survives review:

1. `?offline=maybe` silently re-enabled a queue somebody had switched off, because an
   unrecognised value read as "not off, therefore on".
2. `claimedAt` was doing two jobs — "a drain holds this" and "this is when it last
   tried" — so releasing an entry after a failed attempt also looked like a live
   two-minute lease, and the follow-up drain armed for its two-second backoff found
   nothing to do.
3. Nothing rescheduled a drain once every remaining entry was inside its backoff:
   `online` fires once, and a photo queued offline and then reloaded back into view sat
   there reported as waiting and sent by nothing. The drain now reports when it is worth
   looking again, and the screen arms one timer from it rather than polling — a poll
   would wake a phone in somebody's pocket all evening to serve the few guests with a
   queue.

The risk named here originally — "service-worker lifecycle bugs are hard to reproduce
and easy to ship" — was real and is why the worker does exactly one job. It caches
nothing, intercepts no `fetch` and claims no navigation, so the worst a bug in it can do
is delay a photo. Precaching the app shell belongs with 1.2, and deliberately did not
come along for the ride.

### 9.2 Installable PWA

_Shipped in [#11](https://github.com/Irony42/EventSlide/pull/11)._

An install offer after a guest's first successful upload — not before, because a prompt
on arrival is friction at the worst possible moment.

What was missing turned out to be more than the prompt. The manifest existed but carried
only `favicon.svg`, and **Chromium refuses to make an app installable without a 192px and
a 512px raster icon** — silently: the manifest simply never becomes installable,
`beforeinstallprompt` never fires, and nothing anywhere says why. So the feature had
never been one line of JavaScript away; it had been impossible.

What landed:

- **Five icons**, rendered from the existing `favicon.svg` by `scripts/generateIcons.ts`:
  192 and 512 for Chromium, two maskable variants drawn inside Android's 80% safe zone
  so a launcher's crop does not cut the mark, and a 180px `apple-touch-icon` because iOS
  ignores the manifest's icons entirely and reads a `<link>`. They are committed rather
  than built — Vite copies `web/public` at the start of a build, so a fresh clone running
  `npm run dev` would otherwise have a manifest pointing at four 404s — and
  `scripts/generateIcons.test.ts` re-renders and compares pixels, so editing the mark
  without re-running `npm run build:icons` fails the build rather than shipping last
  quarter's logo to somebody's home screen.
- **The offer itself**, held back until `mine.photos` is non-empty. A guest forty seconds
  from sending their first photo is never interrupted; one who has proved the app works
  is asked once.
- **Two shapes, because the platforms genuinely differ.** Chromium gets a button that
  raises the real prompt. iOS Safari has no API at all, so it gets the one sentence that
  helps — Share, then "Sur l'écran d'accueil" — detected through `navigator.standalone`,
  a feature check rather than a user-agent string. Firefox gets nothing, which is the
  correct answer rather than a card it could not honour.
- **"No" outlives the tab.** A guest who declines at 21:00 is not asked again at
  midnight, which is exactly when the second half of an evening's photos are taken.

One thing the mark itself needed: `favicon.svg` was invalid XML. Its comment named the
accent CSS custom property the way CSS spells it, and `--` is forbidden inside an XML
comment. Every browser had accepted it; `sharp` refused it outright, which is how a file
that had been wrong since it was written came to light.

**The app shell came with it, and not by choice.** Chromium dropped the service-worker
requirement for a _menu_ install (108 on mobile, 112 on desktop), but the algorithm that
fires `beforeinstallprompt` still wants a worker with a `fetch` handler — so the offer
this item is about could not have appeared without one. The worker added in 1.1 had none,
on purpose.

It now precaches the entry bundle and answers for it **network-first**, so a deploy is
never served stale to somebody standing in front of a working access point, and it
refuses to touch anything under `/api/` at all: uploads, media, authorization and the
wall's eight-hour SSE connection take exactly the path they would with no worker
installed. Chrome's own account of relaxing that requirement is that sites gamed it with
empty pass-through handlers which hurt performance, so this one does real work or gets
out of the way entirely. An installed EventSlide now opens with no connection, which is
what an installed app is for.

### 9.3 More wall layouts

_Shipped in [#14](https://github.com/Irony42/EventSlide/pull/14), with the baseline fix it exposed in [#16](https://github.com/Irony42/EventSlide/pull/16)._

`spotlight` and `mosaic` shipped in 2.0. The layout registry was already a closed union
with a per-layout spec, and each addition was contained exactly as predicted:

| Layout      | What it is for                                                                                                    |
| ----------- | ----------------------------------------------------------------------------------------------------------------- |
| `polaroid`  | Three photos as tilted prints on a dark ground. Reads as warm and handmade; the right choice for a small wedding. |
| `filmstrip` | A slow horizontal drift. Good for a cocktail hour where nobody is watching continuously.                          |
| `collage`   | A grid of every photo the wall holds, up to twelve, full from the first frame; cells then turn in turn.           |
| `split`     | Two photos side by side, pairing an old upload with a new one.                                                    |

What landed, and the three decisions that were not obvious from the paragraph above:

- **The drift needed a number the wall already had.** The filmstrip is the only
  animation on the projector that runs for a whole slide, which makes it the one place
  1.0's Ken Burns defect could come back — an animation with a duration of its own
  standing next to a slide interval. `useSlideshow` now reports the interval its own
  clock is running on, and the drift is timed from that; there is no second setting left
  to fall out of step with the first. The track is also keyed on the playlist position,
  so the movement restarts at the instant the content changes rather than drifting out
  of phase with it over eight hours.
- **Superseded 07/12 (UX pass H17): the collage is full from its first frame.** The growth below left the screen about 70 % empty for the first minute.
- **"Fills over the evening" became "fills over the first twelve slides."** The collage
  grows from one cell to twelve and then recycles a cell in turn. A grid that genuinely
  grew for eight hours would end the night at a photo per few hundred pixels, which is
  the point at which a face stops being a face from five metres — so the growth is the
  first minutes of the evening, and the ceiling is the renderer's `COLLAGE_CELLS`, which
  mirrors `wallLayoutSpec('collage').slotCount` and cannot be joined to it: the import
  boundary keeps the domain out of `web/`, so the number is pinned twice and the two can
  drift. **The fill is per-screen and does not synchronise.** It comes from the count of
  slides that browser has shown, so a kiosk that reloads at 23:00 drops back to one cell
  and takes twelve slides to refill. Which photo sits in which cell is derived from the
  playlist position alone, so two screens on the same index compose the same grid — but
  nothing in this build gives two screens a shared cursor in the first place: trap 7
  removed `sessionStorage`, and `useSlideshow` still adopts the newest photo on its own
  first frame. Synchronised projectors would need a cursor on the wire, which is not
  this item.
- **The polaroid needed the palette's first light ground.** `--surface-print`,
  `--text-print` and `--text-print-secondary`, for paper and for the two weights of
  pencil on it. It is the one caption in the product that is ink on a material rather
  than light over a photograph, and both inks are held to the wall's 7:1 contrast bar by
  `tokens.contrast.test.ts`. The credit was briefly `opacity: 0.75` over the mat instead,
  which measured 5.6:1 and which that test was structurally unable to see — so it now
  also refuses any `opacity` on caption text, because a ratio between two declared
  colours says nothing about a composite.
- **The wall had a corner it had never told anyone about.** The join card is the default
  state, bottom-right, and the two new layouts that centre a caption in the bottom band
  printed the guest's words under it — cut mid-word, and photographed as correct by the
  first baselines. The wall now declares the corner (`--wall-chrome-inline-end`, from the
  card's own `--wall-join-card` width) and `polaroid` and `split` lay out inside what is
  left. The card yields rather than the caption, because a caption is content and a card
  is chrome; and because the card is dismissible, the width comes back with one Escape
  rather than being a standing tax. Details and the measurements in DESIGN-SYSTEM.md §9.

Under `prefers-reduced-motion`, the polaroid's landing and the filmstrip's drift are
declined outright in JavaScript; the collage's cell arrival ends at the cell's resting
state, so the `base.css` collapse lands exactly where the animation would have. `L` walks
all six layouts and wraps — 2.0's two first, so the first press still lands on the mosaic.

### 9.4 Moderation on a phone

_Shipped in [#13](https://github.com/Irony42/EventSlide/pull/13); the card was taller than the phone it was held on until [#17](https://github.com/Irony42/EventSlide/pull/17)._

The host is not at the laptop. They are at a table, standing, holding a phone. The
moderation console is built for a keyboard, and no amount of responsive CSS makes a
dense grid workable one-handed.

A separate mobile surface: one photo at a time, swipe right to publish and left to
refuse, undo always reachable. Reuses every use case; it is a view, not a feature.

What landed, first at `/admin/events/:slug/moderation/mobile` with its own tile on the event page:

> **Since 11/11 there is one address.** `/admin/events/:slug/moderation` opens the phone's
> screen on a phone (narrow, or a finger on a screen under 1024 px) and the console elsewhere; each screen has a
> button to the other, and that choice is remembered on the device (`web/src/lib/moderationView.ts`).
> The event page has one "Modérer" tile and no second tile for the phone. The old `/mobile`
> address still works: it remembers the phone's screen and redirects.

- **No server code at all.** No endpoint, no use case, no migration. The screen is a
  second view over `useModerationQueue` — same fetch, same SSE channel, same decisions —
  which is what the entry meant by "a view, not a feature", and it is worth saying twice
  because a mobile surface is exactly the kind of thing that grows its own API.
- **The gesture is arithmetic, not a library.** `web/src/features/moderation/swipe/`
  holds a pure reading of a drag — how far commits, when the direction is announced,
  what taking it back means — tested without a DOM; `hooks/useSwipeDecision.ts` feeds it
  pointer events. There is no CDN and no new runtime dependency on a host's phone.
- **Every decision is also a button.** A swipe-only console is unusable with a screen
  reader and unusable one-handed by somebody with limited mobility, so the gesture is a
  shortcut over the same two controls, and the e2e measures their touch targets on a
  real phone viewport.

**Where it does not match the entry above, and why.** "Undo always reachable" is not
literally deliverable on this surface without server work the entry forbids. A photo
awaiting a decision has no status any verb puts it back into — `pending` is not a
moderation outcome — so `useModerationQueue` offered nothing after a decision on a fresh
photo. What shipped instead is that **a publication is taken back with `hide`**:

- **A publication can be taken back**, with `hide`. The photo leaves the wall, which is
  what the host meant, and lands in "Retirées" rather than back in the queue — so the
  notice reads "Retirer" and the console says "retirée de l'écran" rather than claiming a
  decision was cancelled.
- **A refusal cannot**, here or anywhere. The only verb that would reverse it is
  `publish`, on a photo the host has just turned down, which would put it on a screen in
  front of the room with nobody's approval behind it. `src/domain/moderation/
moderationDecision.ts` refuses the same inference, and this agrees with it. The desktop
  console says where the photo went instead ("Voir dans Refusées"), and a bulk refusal asks
  first (from three photos) as soon as one photo is not on the wall, since that batch has no
  way back. A hidden photo is in that case too: a refused photo may return to the wall and
  nowhere else, so refusing a hidden one is not offered an undo either.

This was an opt-in option, `useModerationQueue(slug, { undoOfPublish: 'hide' })`, passed by
the phone console alone, and the desktop console kept the opposite on the argument that the
published tile "is still sitting there with the button on it". It is not: the server signals
`photo.moderated`, the console reloads "En attente" and the tile is gone within the second, so
a mis-pressed P left a photo on the wall that only a change of tab could take down (UX review
of 2026-10-30, MOD-1). The option is gone and the behaviour is the same on both consoles.
Restoring a photo to `pending` — a true undo, and the only one that would satisfy the entry as
written — needs the server to record where a decision came from, which is a use case and a
migration, so it belongs in its own roadmap item rather than in this one.

The phone console also shows **"Dernières photos à l'écran"** (MOD-2): the six latest published
photos by upload time, read beside the queue with `status=published&limit=6`. It is a strip of the
latest, not a claim about what the room is looking at: the wall also cycles through older photos,
and ordering by publication time is a follow-up (MOD-5). A touch opens one with a single action,
"Retirer de l'écran", and the photo stays in the album.

### 9.5 Scheduled open and close

_Shipped in [#15](https://github.com/Irony42/EventSlide/pull/15)._

An event goes live at 18:00 and closes at 02:00 without anyone remembering. Two fields on
the aggregate, a migration, and a sweeper that applies them — the small item on this list,
and the one that most often decides whether a host has to stand at a laptop at midnight.

The thing it taught was not about scheduling. Its visual job was red on `main` before it
began, because the polaroid wall tilts each print by a hash of its photo id and every
seeded run produced fresh ids: the baseline was comparing forty-seven thousand pixels of
nothing. Deterministic ids under `E2E_HOOKS` fixed it, and this point's green visual run
is what proved it.

### 9.6 Spoken captions — **Considered and declined**

_Recording a voice message is a different thing, and was built: see [2.11](#211-voice-message-in-the-guestbook-p2-effort-l-risk-medium)._

_Recorded in [#12](https://github.com/Irony42/EventSlide/pull/12). Not built, and this is the reasoning, kept so it is not rediscovered._

The Web Speech API for the caption field. Typing on a phone in a dark room with a drink
in hand is the reason most photos arrive without a caption, and captions are what make
the wall feel like the room rather than a screensaver. The problem is real and the entry
below is kept so nobody proposes it a third time without knowing what it costs.

It was built, and it worked. It is not being shipped, for one reason: **`SpeechRecognition`
is not an on-device API in the browsers that have it.** Chrome streams the captured audio
to Google's recognition service and Safari to Apple's, over their own connections. No
header and no setting this application controls keeps that audio local, or in the EU, or
out of a third party's logs.

That is irreconcilable with the posture the rest of this product is built on. There is no
CDN here; the fonts are self-hosted **specifically** to deny Google a log of every guest's
IP address ([SECURITY.md §8](SECURITY.md)); EXIF is stripped on ingest so a guest's phone
does not hand over the venue's GPS coordinates. A guest at somebody else's wedding did not
choose this software and often does not know it exists, which raises the bar rather than
lowering it. Shipping a button that sends their voice — and the conversation of everyone
standing near them — to Google would undo in one feature what several others exist to
protect.

The implementation answered every objection it could. It told the guest where the audio
was going before they pressed rather than after, it kept typing unchanged and always
available, and the operator could switch it off in one line. None of that changes what
happens when a guest does press it.

What would change the decision: an on-device recognition engine the browser exposes
without a network round trip. Chrome has shipped on-device speech in other surfaces and
the Web Speech API may follow. Until then the honest answer is that this product cannot
offer dictation without breaking a promise it makes everywhere else, and a caption typed
with one thumb is a smaller loss than that.

The two things the attempt did turn up are worth keeping either way:

- `Permissions-Policy` sends `microphone=()`, and an **empty allowlist disables a feature
  for the document itself**, not only for embedded frames. Anything reaching for the
  microphone or the camera here will hit that first, with `service-not-allowed` and no
  prompt, and no clue as to why.
- A single `SpeechRecognition` object reused across sessions delivers a dead session's
  `aborted`/`end` pair to the next session's handlers. Whoever tries this next: build one
  per session and detach its handlers before aborting.

---

### 9.7 Short video clips

_Shipped in [#18](https://github.com/Irony42/EventSlide/pull/18) (server) and
[#19](https://github.com/Irony42/EventSlide/pull/19) (guest, moderation and wall)._

The most-requested thing at weddings and the hardest item on this list. 5–15 seconds,
transcoded to a web-friendly H.264/AAC, muted on the wall with a duration cap and its own
quota line.

The risk named here was real and is where the work went. `ffmpeg` is a large native
dependency, transcoding is CPU-bound in a way image resizing is not, and a single 4K clip
can outweigh a hundred photos — so it needed a job queue and backpressure, the first
thing in this document to change the architecture rather than extend it.

What landed:

- A `ClipJob` aggregate **separate from `Photo`**, so a clip still encoding has no
  `photos` row at all and "reaches the wall half-encoded" is unrepresentable rather than
  filtered out downstream. A finished clip becomes a facet on `Photo`.
- **Reserve, then write.** The row is inserted before a byte is on disk, deciding queue
  depth, quota and source uniqueness in one transaction. A refusal costs nothing, the
  quota counts what is actually on the disk, and deleting is safe because the row is the
  proof of ownership.
- One in-process worker at concurrency 1 with a lease; ffmpeg as the system binary, input
  demuxer pinned, metadata and chapters dropped, output capped in duration, pixels and
  bytes.
- Backpressure is `429` with `Retry-After`, never `413`, and the guest surface
  **honours** the delay rather than displaying it — the bytes are written before the queue
  is consulted, so an early retry costs the guest their upload twice.
- Clips are deliberately **not** queued in the offline outbox. A phone holding 80 MB it
  cannot send is a phone that never sends anything else either.
- On the wall, only `spotlight` and `split` play; the other four show the poster. That
  rule lives in the domain with a client mirror and a contract test that fails naming the
  layout when they drift — `collage` would ask a venue mini-PC for twelve simultaneous
  decodes.
- A media reconciliation sweep that three comments in the tree already assumed existed.

**What it cost, and the part worth carrying forward.** Seven adversarial review rounds ran
against the two halves. Every one started from a green `npm run verify` and every one
found something the suite had passed over: two guests sending the same video destroyed it;
a clip refused because the album was full could never be sent again even after the host
made room; a crash stranded a reservation for a whole evening; an `unlink` throwing on a
read-only mount wedged a row in `running` for the life of the process; the wall swapped a
clip for its poster at the start of every crossfade.

They share one shape. **Every defect that survived lived in a rule stated only in a
comment** — prose asserting an invariant, with no test that failed when it broke. The
file-descriptor leak is the cleanest example: `mediaRoutes` opened a byte stream merely to
learn an object's size, and a comment calling that stream "cheap" is what made it look
safe to six consecutive reviews. A `<video>` seeking would have climbed to `EMFILE` and
taken the wall down mid-event. It was found by an external reviewer who looked at the read
path while everyone else was looking at writes.
