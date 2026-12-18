# ADR 0010 — Event ambiances, and the Guinguette as the product's own look

## Status

Accepted, shipped in 3.1.0 (#254). The field, its storage, its wire shape, the picker, the root
look, six ambiances (ten since 09/12/2026, twelve since 11/12/2026), the clothesline layout and the host's venue photograph are built and tested.
**Not built**, and said so: ambiance-specific wall layouts (every ambiance has no opinion, and the
clothesline is one `L` away), the ornaments on the wall's join card, the marker strokes in the
moderation console, and a measurement of text over the photographs at the **wall**'s centre (the
phone's top half is measured).

## Date

2026-10-28

## Context

The UI/UX review of 28 October (`eventslide-suivi/rapports/revue-ui-ux-2026-10-28.html`) found that
EventSlide has no identity of its own. Its palette was the default of a dark SaaS console: a slate
ground at hue 265, a lavender accent at 305, the system face, no wordmark. Nothing a guest saw could
tell them which product made the wall they were looking at, and nothing distinguished one evening
from another beyond one accent hue.

The event theme of roadmap 2.2 already lets a host move four things: an accent hue, a font pairing,
a frame style and a material. Each is a closed vocabulary or a single angle, chosen that way so that
no host can pick an unreadable screen. What a host cannot choose is a **world**: the surfaces, the
inks, the faces and the ornaments that together make a wedding look different from a village party.
A fifth independent knob per property would put the legibility rule back in the host's hands, which
is what 2.2 refused to do.

The first prototype made the **Chambre noire** (velvet black, a red safelight, paper as the only
light thing) the product's own look and the **Guinguette champêtre** its first festive ambiance.
**On 28/10 Pierre abandoned the Chambre noire.** What worked in the Guinguette was a real photograph
of a place behind the page, graded so the text stays legible, real materials (kraft, gingham,
linen) and a typeface with character; the darkroom had none of those. The v7 mockup
(`rapports/themes-v7-propositions-2026-10-28.html`) proposed five worlds built the same way, and
Pierre picked four of them to sit beside the Guinguette.

## Decision

1. **An event's theme names an ambiance**: `ambiance: 'guinguette' | 'riviera' | 'champs' |
'bivouac' | 'cabaret' | 'noces'`, beside the accent, the pairing, the frame and the material, in
   `src/domain/events/eventTheme.ts`. It is a closed vocabulary; adding an ambiance is a code change
   with its own review, never host input.
2. **The Guinguette is the root.** It is the product's own look and the default ambiance, so it emits
   no attribute and its values are `:root`'s. The console, the sign-in page and the dashboard wear
   it too, which is intended. The Chambre noire is deleted: its palette, the safelight glow, the two
   drifting leaks and their motion-budget entry.
3. **The other four are blocks in `tokens.css`**, selected by `[data-event-ambiance='…']` on the
   themed surface and by `:root:has(…)` for the page around it, so the body, the header and the
   ornaments follow in the same paint. A template preview in the console is excluded by its marker.
   A block restates everything it moves, and `--accent-texture` and `--button-radius` too, because
   the root has kraft fibres and a rounded control; the wall's join card and the ground are restated
   because a property that references another is substituted where it is declared.
4. **The whole evening wears it, console included.** The guest's phone and the wall are themed
   surfaces; every other page that is about one event carries an `AmbianceMarker`. The accent, the
   pairing and the frame still stay off the console, and the semantic colours are fixed in every
   ambiance, so the moderation queue keeps its working vocabulary.
5. **The host's other choices still apply on top.** A chosen accent wins over the ambiance's on the
   same element, because `[data-event-accent]` is declared after the ambiance blocks. That block also
   drops the kraft fibres (they were measured under the kraft label, not under a hue a host chose) and
   re-derives the wall's join card, which is the accent paper.
6. **Every ambiance passes the same contrast bars on its own surfaces** (`tokens.contrast.test.ts`
   measures each block separately, the Guinguette's being the root's): the inks on all three
   surfaces, the label on its accent, the status glyphs, the border, the focus ring, the accent
   at all 360 hues, the glass over white at the lowest alpha that holds, and the kraft fibres where
   they are darkest. `scripts/ambianceGround.test.ts` reads each bundled photograph, crops it as a
   phone does, applies the declared grade and holds the three inks to 4.5:1 on the 99th percentile
   of the top half; each grade's top alpha is the lowest that holds, with one named exception
   (Bivouac keeps a floor because its night sky is already dark and a flame can sit in the wall's
   centre).
7. **Faces are bundled, never fetched**, OFL, latin and latin-ext, `font-display: swap`. A browser
   downloads a face only when an element on screen uses it. A face that ships one instance is
   declared over a weight range so a bold label never asks the browser to synthesise one.
8. **Each ambiance photographs its ground** (Unsplash licence, credited in `web/public/licenses/`),
   on a fixed layer of its own under a grade, and on the wall behind the layouts.
9. **Ornaments are a strip along the top or the foot of the page, on the guest's pages and on the console, never on the wall**
   (principle 1: a strip over a projected photograph is the one place they would break it). They are
   absolute on the body, not fixed (03/12/2026: a fixed strip cut through headings and links while the page
   scrolled under it). They never move, so reduced motion has nothing to stop.
10. **A host's stored theme may still say `darkroom`**, and so may a guest's `sessionStorage`
    (the prototype ran on Pierre's local database). It is read as `guinguette` in the settings
    parser and in `readEventTheme`, and is written back as that on the next save. The request schema
    accepts the new vocabulary only: a legacy name is read, never written.
11. **A host may replace the ground with a photograph of their own venue** (28/10), one per event,
    for **every** ambiance (each one photographs its ground, the root look included). It is the
    host's, not the ambiance's, so it follows the host through a change of ambiance, and removing it
    brings the ambiance's own back.
    - _Where it lives._ `EventSettings.venuePhoto`, a SHA-256 digest **beside the theme**, not in it:
      a theme is replaced whole by `PATCH /settings`, and a host changing an accent must not be able
      to drop a photograph that arrives by its own route. The wire carries it as `theme.groundUrl`,
      which a settings save reads and ignores (a client echoing the theme back is not refused).
    - _The file._ The existing upload safety, unchanged in kind: format by magic bytes, pixel budget
      from the header, `rotate()` before resize, **all metadata stripped** (a venue photograph carries
      the venue's GPS position), 1600 px WebP at quality 60, re-encoded and never passed through,
      stored as `<event>/ground/<ab>/<sha256>.webp` and served only through the application, only
      while the settings name that digest. It is a `ground` media variant outside the variants a
      photograph's route can name.
    - _Quota._ Not counted: the quota guards guests' photographs and is enforced in a transaction
      over their rows; one file per event, replaced in place and bounded at 1 MiB cannot exhaust it,
      and counting it would let a decoration refuse a guest. The reconciliation sweep, the backup and
      the purge script all know that the settings name a file no row does.
    - _Legibility._ The photograph is nobody's measured photograph, so it is **not** held to the
      derived per-photograph grade, and no per-photo measurement is attempted. It is held to
      something stronger and simpler: the ambiance's own grade plus one more coat of its own surface
      colour (`--ambiance-scrim`, declared in each block: 0.30, and 0.70 for the Bivouac, whose
      bundled photograph is dark and whose grade is therefore thin), and
      `scripts/ambianceGround.test.ts` proves all three inks keep 4.5:1 over a **pure white**
      photograph, the brightest a photograph can be, in each of the six (each of the twelve since 11/12/2026). Any real photograph is
      darker than that bound. What it does not promise is that a venue photograph looks good under
      the grade, only that it cannot make the text unreadable.
    - _Painting without a flash._ `html::before` can only read the root's custom properties, so the
      photograph travels as an **inline custom property on the element that is dressed** (the themed
      surface, or the ambiance marker, which then is not `hidden`), set in the same render. That
      element paints its own fixed `::before` with the same grade, the scrim and the same stack
      position, the root's bundled layer is emptied, and on the wall `[data-venue-ground='wall']`
      re-declares `--wall-ground` with the scrim layered in. The template preview is excluded like
      every ambiance rule. The URL is only accepted if it matches the path this product mints, since
      it is written into a CSS `url()`.
    - _Not done, said so._ The shared gallery shows the ambiance's own ground (its route is the
      wall's, which an archived event does not serve). A projector that is already running learns of
      a new photograph at its next playlist change or reload until `sameSettings` in the wall's
      playlist hook compares `theme.groundUrl`; that hook belongs to the wall's own change and is
      recorded in the pull request.

### What each ambiance is

| Ambiance (fr) | Palette and ground                                                                                | Faces                                           | Ornament                                           | Control      |
| ------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------- | ------------ |
| Guinguette    | wood-brown, cream, kraft; a garden's string lights                                                | Instrument Serif, Bricolage Grotesque           | filament bulbs on top, gingham below               | rounded      |
| Riviera       | navy, a sail's white; a sea at sunset                                                             | Playfair Display                                | breton stripe top and bottom                       | pill         |
| Champs d'or   | earth, honey; tall grass in golden light                                                          | Fraunces                                        | linen strip below                                  | pill         |
| Bivouac       | night blue, ember; a campfire under stars                                                         | Bricolage Grotesque (800)                       | tartan strip below                                 | small radius |
| Cabaret       | ebony, champagne gold; a velvet curtain                                                           | Poiret One, Playfair Display for headings       | art-deco fan line, double rule                     | square       |
| Noces         | **light**: white and ivory, wine-grey inks, crimson; red roses on white paper under an ivory veil | Instrument Serif, Playfair Display for headings | thin red double rule, a line of red petals         | pill         |
| Veillée       | fir green, warm gold; a lit fir in the dark, bokeh of string lights                               | Fraunces, its italic for the display            | fir garland, bulbs, a bauble; gold ribbon          | pill         |
| Flocons       | **light**: snow white, fir-green inks; snowy firs in a pale mist                                  | Playfair Display (500)                          | snowflakes on top, knitted jacquard below          | rounded      |
| Minuit        | midnight blue, gold; fireworks over a city skyline                                                | Outfit (300)                                    | streamers and confetti, a dotted rule              | pill         |
| Champagne     | **light**: cream, black ink, pale gold; a gold bubble blur                                        | Cormorant Garamond, its italic for the display  | gold fringe on top, bubbles below                  | pill         |
| Billet doux   | burgundy and plum, cream and blush inks, rose-red; a love letter under a red wax seal on velvet   | Cormorant Garamond, its italic for the display  | a thread of small hearts, a rule with a seal       | pill         |
| Sortilège     | indigo night, bone-white inks, pumpkin orange; a large moon, bare branches, lit jack-o'-lanterns  | Fraunces (700 for the display)                  | swag of lanterns and a bat, a rule with a crescent | rounded      |

The Noces is the one **light** ambiance (Pierre, 28/10: "des menus dans les tons blancs et des
highlights rouges"). Light is a **polarity**, and the tests treat it as one rather than as an
exception: whichever side of its grade an ink lies on decides which end of the photograph is the
worst case.

- `scripts/ambianceGround.test.ts` holds a light ink to the 99th percentile (brightest) of the
  graded photograph and a dark ink to the **1st** (darkest); the lowest-top-alpha derivation runs
  both ways. The host's-own-photograph check uses **pure white** under a dark grade and **pure
  black** under a light one. The grade is an ivory veil (0.74 at the top, the lowest that holds).
- `tokens.contrast.test.ts` picks the worst photograph under the glass the same way, and measures
  the wall's inks, the wall's join card (white paper, red ink) and the `--surface-scrim` (ivory
  in the Noces, so a caption's dark ink reads over a black photograph) in every ambiance.
- The semantic colours are restated darker in the Noces (the root's are tuned for dark surfaces),
  and a host's chosen accent hue is derived by the Noces' own rule
  (`[data-event-ambiance='noces'][data-event-accent]`, 40% lightness, white label) because the
  generic pastel derivation cannot be read on ivory. The accent is 45% lightness: the 7:1 bar for
  the accent on `--surface-base` is what caps it, not taste.

### What it costs, in bytes (all lazy: nothing downloads until the ambiance is on screen)

- Photographs: 25 KB (Guinguette), 26 KB (Riviera), 104 KB (Bivouac), 106 KB (Champs d'or), 90 KB
  (Cabaret, re-encoded at 1400 px wide), 109 KB (Noces).
- Faces: Instrument Serif 67 KB and Bricolage Grotesque 56 KB (root), Playfair Display 73 KB,
  Fraunces 146 KB, Poiret One 13 KB, each for all of its styles and both subsets; a phone fetches
  the latin subset of the styles it shows, a third to a half of that.

## Consequences

### Positive

- The product has a look of its own that speaks about photographs rather than about software, and
  a guest, a host and the room all see the same one.
- A host chooses a world in one control, and still cannot choose an unreadable screen.
- Ambiances are cheap to add once the mechanism exists: a token block, a photograph, a contrast run,
  ornaments in CSS.

### Negative

- **The glass split is back to a few points.** On the Guinguette's raised brown the photograph floor
  is 0.96 and our own ground 0.93, because the kraft button is darker than white.
- Each ambiance multiplies the visual baselines of the guest's phone and the wall, so the catalogue
  has to stay small.
- `:root:has()` makes the page's palette depend on what is mounted inside it. A themed surface left
  mounted by mistake would re-skin whatever surrounds it.
- The wall's loading and error states carry no layout marker, so for a moment the ornaments are
  excluded only by the layout once it is known.
- The wall still carries the markup and stylesheet of the blurred letterbox (`--wall-ambient`),
  switched off by a token because every ambiance paints a ground of its own. Deleting it touches the
  wall's own folder and is left to that change.
- The default accent hue 305 is a sentinel meaning "the product's own kraft", so violet itself can no
  longer be chosen. A nullable accent would say this better.
- Poiret One is a hairline face: it is the event's name and the wall's captions in the Cabaret, not
  body text, and the wall's scrim is what carries it over a photograph.

### Neutral

- No migration: `settings` is opaque JSON and an absent `ambiance` reads as the Guinguette.
- Templates: wedding starts on Champs d'or, party on Bivouac, birthday and conference on the
  Guinguette.
- Decorative colours (bulbs, gingham, linen, stripes, tartan, gold) are tokens of their ambiance and
  never mark a control, so the "one accent, reserved for the action" rule still holds.
- A scheduled announcement's pill (spec 21, discreet kind) is not the fixed ornament principle 9 refuses: it has a
  cause (the host wrote it), an end written on it and imposed by the domain (30 minutes, like the challenge banner),
  a return to the bare screen (two are at least a minute apart) and a bounded footprint. §6 of
  `eventslide-suivi/specs/21-annonces-programmees.md` carries the argument.

## Alternatives considered

- **More independent knobs** (surface hue, ink warmth, heading face). Rejected: the legibility of a
  pair depends on both halves, so independent knobs either need a rule over their product, which is
  an ambiance with extra steps, or let a host build an unreadable screen.
- **Free CSS per event.** Rejected for the same reason, and because the CSP and the baselines make it
  unreviewable.
- **A per-user console theme instead.** Compatible and still possible later, as a reader's
  preference like the language. It does not answer the question, which is about the evening.
- **Keeping the Chambre noire as the root and adding festive ambiances.** Rejected by Pierre on
  28/10: it had no photograph, no material and no face of its own beyond a palette.

## Related

- [ADR 0006](0006-own-design-system.md): the design system this extends.
- [docs/DESIGN-SYSTEM.md](../DESIGN-SYSTEM.md) §12 (per-event theming) and §13 (glass).
- `web/src/design-system/tokens.css`, `web/src/design-system/base.css`,
  `web/src/design-system/eventTheme.ts`, `src/domain/events/eventTheme.ts`.

## Amendment of 29/10: the default look is the violet again, the Guinguette an ambiance, the glass visible

**Decision (Pierre, 29/10):** « Par défaut le thème guinguette ça va pas. Remet le thème violet avec
l'effet liquid glass qu'on avait avant par défaut, mais garde les thèmes au choix. » This reverses
decision 2 above and nothing else; every other decision of this ADR stands.

1. **A new default ambiance, `eventslide`** (« EventSlide »), listed first in `THEME_AMBIANCES`
   (domain and web mirror) and in `THEME_FACES`. It is the 3.0 look: a slate ground at hue 265, the
   lavender accent at 305, the system face, the 3.0 radii. It is the `:root` again and emits no
   attribute; `DEFAULT_EVENT_THEME.ambiance` is `eventslide`. No ornament, no photograph.
2. **The Guinguette is an ordinary block**, `[data-event-ambiance='guinguette']` with its
   `:root:has()` twin, carrying everything the root carried from 3.1.0 to today (palette, kraft
   fibres, faces, ground photograph, grade, wall ground, glass tints, decor tokens); its bulbs and
   gingham in `base.css` are keyed on its own marker like the others'.
3. **Stored data.** An event whose stored theme has **no** `ambiance` (written before 3.1) now reads
   `eventslide`: that is what it rendered before 3.1, so it is the least surprising reading.
   `restoreEventTheme` is unchanged (it validates what it is given), the repository's
   "added later" rule and the web's `readEventTheme` both fall back to `DEFAULT_EVENT_THEME` and
   so agree, and tests pin the three. **An event that stored `guinguette` explicitly stays on the
   Guinguette**, and that includes an event created on 3.1.0 with the default theme, whose settings
   carry `guinguette` in full: the data cannot tell it from a choice, and a host sees the pick in
   the settings form and changes it there. **The legacy name `darkroom` now maps to `eventslide`**
   (it was the old dark default, which is what the violet is), in the domain's `LEGACY_AMBIANCES`
   and in the web's `readThemeAmbiance`, and is written back as that on the next save.
4. **Templates.** Birthday and conference now choose `eventslide`; wedding (Champs d'or) and party
   (Bivouac) are unchanged.
5. **The glass is made visible, and its alpha is still derived.** Over a white photograph the
   palette's headroom leaves a pane at 0.95, five per cent of the world, which nobody reads as
   glass; over a dark ground a lower alpha is legible but shows almost nothing (a pane can be at
   most as light as `--surface-overlay` at its worst pixel, so the visible modulation is bounded by
   five points of lightness whatever the alpha). The lever that moves the worst case is the
   backdrop, so `--glass-filter` now ends in `brightness(var(--glass-brightness))` with `0.32`:
   what a pane meets is scaled to at most that grey before the tint lands on it, and the floors are
   derived against that grey. Results, by the same bars and the same "one point thinner fails":
   **photo tier 0.80** (white dimmed), **ground tier 0.61** (the lighter of the lightest accent field
   and the aurora's brightest pixel, dimmed). The ambiances inherit the dimming and keep the tints
   they had (derived over undimmed white: conservative for a light ink, unmoved for a dark one).
   `plain` is still `--surface-raised` at full alpha with no filter, and reduced transparency and
   more contrast still land there.
6. **The aurora**: the root's ground is three static radial glows (violet, indigo, lavender, each a
   token at 24 to 25% lightness) over the slate base, painted like every other ground (`html::before`,
   behind the wall). Text sits on it directly, so the per-channel maximum of the base and the three
   glows, which bounds every pixel of it, is held to 12, 7 and 4.5:1 for the three inks.
   **A host's own venue photograph under the root look** is covered by a flat coat of 90% of the
   base, the lowest share that keeps all three inks above 4.5:1 over pure white (derived, one point
   thinner fails): this palette's dim inks ask for more of it than the Guinguette's warm ones, so
   the photograph is mostly veiled there.

**Follow-ups on review (29/10).** Noces and Sur mesure light restate `--glass-brightness: 1` and the
filter that reads it (their worst photograph is black, which dimming cannot move; a dimmed bright
backdrop would grey a light pane). A miniature (template preview, the settings frames) always
carries `data-event-ambiance`, the default included, and `:root` and
`[data-event-ambiance='eventslide']` share one declaration block, so a preview of the violet inside
a page that wears another ambiance takes the root look back. The Guinguette restates `--qr-field`,
`--qr-ink` and `--glass-opaque` for the same reason. **`--surface-scrim` moves from 0.82 to 0.83 in
Riviera, Champs d'or, Bivouac and Cabaret**, which inherited the root's: one point denser, held by
the same wall bars; the Guinguette restates its own 0.82. Events saved as `guinguette` on 3.1.0 are
not migrated.

**Not done, said so.** The ambiances keep the 0.96 and 0.93 tints
they had; making them as visible is a per-ambiance derivation.

## Note of 30/10/2026: the glass tints are retired

[ADR 0012](0012-retire-glass.md) retired the liquid-glass material. Every mention above of glass tints
(`--glass-tint-photo`, `--glass-tint-ground`, `--glass-brightness`, `--glass-filter`) and of the
derived alphas describes what shipped in 3.0 to 3.2 and no longer exists: panes are opaque
`--surface-raised`, and each ambiance keeps only its pane hairline and highlight (`--pane-border`,
`--pane-highlight`). The ambiances themselves, their contrast bars on opaque surfaces and the
decisions about faces, grounds and ornaments stand.

## Amendment of 08/11/2026: a photo awaiting the host is undeveloped, no longer a negative

A guest's "Vos envois" list showed a photo still waiting for the host as its colour negative
(`filter: invert(1) grayscale(0.35) contrast(0.9)`), developing into the print once published. The
idea was a metaphor of the print; the screen read as a defect. The maintainer took the inverted
colours for a display bug on his phone, so guests will too, and a bug-looking thumbnail on the
one screen where a guest checks that a photo arrived costs more than the metaphor earns.

**Decision (maintainer, 08/11/2026):** keep "not yet developed", make it legible. A pending photo
is `grayscale(1) contrast(0.8) brightness(1.1)`: black and white, a little faded, plainly the same
photograph, and **never inverted**. It still transitions to full colour when the host publishes it
(the `transition: filter` on `.thumb`). The class is `.undeveloped` (it was `.negative`). The status
badge still says "pending" in words, so the filter is never the only signal. The negative was
applied only to guest-side pending thumbnails: no other surface (moderation console, wall, photo
book) inverts anything.

## Amendment of 09/12/2026: four festive ambiances

**Decision (maintainer, 09/12/2026, from the mock-ups of the same day):** two ambiances for Christmas,
**Veillée** (dark) and **Flocons** (light), and two for New Year's Eve, **Minuit** (dark) and
**Champagne** (light), all four in the catalogue rather than one per festival. They are ordinary
members of `THEME_AMBIANCES` and of `THEME_FACES`, so Sur mesure can borrow their faces; the table
above has their rows.

- **The grounds are painted, not photographed.** Each ground is drawn on a canvas by a script
  (fir, bokeh, snow, fireworks and skyline, bubbles) and encoded at WebP q62, 1600 px wide:
  20 KB (Veillée), 22 KB (Flocons), 87 KB (Minuit), 17 KB (Champagne). They are original artwork of
  the project, so `PHOTOS.txt` names no photographer for them.
- **Three light ambiances now, not one.** Flocons and Champagne follow the Noces' polarity rules:
  `color-scheme: light`, the Noces' darker semantic colours, their own host-accent derivation
  (`[data-event-ambiance='flocons'|'champagne'][data-event-accent]`), an ivory or snow scrim. The
  sentence above that calls the Noces "the one light ambiance" describes 3.x up to this amendment.
- **The grades are derived**, as before: Veillée 0.46, Flocons 0.58, Minuit 0.56. Champagne's ground
  is pale enough that the dark inks hold with no grade at all, so its 0.5 is a floor, listed in
  `FLOORED` with its reason. The coat over a host's own photograph is derived the same way: 55 %
  (Veillée), 45 % (Flocons), 42 % (Minuit), 52 % (Champagne).
- **The italic display faces are aliases.** Veillée's display is Fraunces' italic and Champagne's is
  Cormorant Garamond's, declared as the upright families `'Fraunces Italic'` and
  `'Cormorant Garamond Italic'` over the italic files already shipped, so no token for a font style
  was added and every surface that reads `--font-display` gets the italic.
- **No new font file.** Outfit and Cormorant Garamond were already bundled for the printed cards
  (spec 28); an ambiance that names them now loads them on the guest's phone and the wall, latin
  subset first (Outfit 32 KB, Cormorant 40 KB per style).
- **The ornaments are SVG data URIs held in `tokens.css`** (`--decor-top`, `--decor-bottom`),
  because their colours are raw values and `tokens.css` is the only file allowed to hold one; the
  strips in `base.css` only size and repeat them. Never on the wall, never on paper, as before.

## Amendment of 11/12/2026: Valentine's Day and Halloween

**Decision (maintainer, 11/12/2026):** two more ambiances, so that the site's Valentine and Halloween
guides can name them: **Billet doux** (`billetdoux`, a love letter) and **Sortilège** (`sortilege`,
Halloween), both **dark**, after Champagne in `THEME_AMBIANCES` and `THEME_FACES`. Names in the seven
languages: Billet doux, Love letter, Liefdesbrief, Carta de amor (pt and es), Liebesbrief, Lettera
d'amore; Sortilège, Spellbound, Betoverd, Feitiço, Zauberbann, Hechizo, Incantesimo.

- **Painted grounds**, as the four festive ones, by the script of
  `eventslide-suivi/maquettes/ambiances-vh-2026-12-11/grounds/`: a velvet table with warm lights out of
  focus, a sealed letter and petals low on the right (14 KB), and an indigo night with a large moon,
  bare branches, a few bats, lit jack-o'-lanterns and ground mist (22 KB). Original artwork, AGPL-3.0.
- **The grade is a floor, not a derivation, in both** (`FLOORED` in `scripts/ambianceGround.test.ts`):
  both grounds are dark already and the inks hold with almost no veil (0.05 would hold on the phone), but
  the letter and the moon sit near what the wall prints its title over, so the top alpha is 0.40. The coat
  over a host's own photograph is derived: 56 % (Billet doux), 57 % (Sortilège), the lowest that keeps the
  three inks at 4.5:1 over pure white.
- **No new face.** Billet doux reuses Cormorant Garamond and its italic alias (the display, as Champagne);
  Sortilège sets Fraunces upright at 700, soft and a little wonky, and keeps the italic alias for the
  carton's italic, as Veillée does the other way round.
- **Ornaments** (SVG data URIs in `tokens.css`, never on the wall or on paper): a thread of small hearts
  and, at the foot, a thin rule around a red wax seal; a swag of tiny lanterns with a bat, and a rule
  around a crescent moon. Red and orange are decoration, and the accent is the only colour that marks a control.
- Both ambiances take the generic accent derivation for a host's chosen hue: they are dark, so the
  pastel it produces holds, and `tokens.contrast.test.ts` measures it like Veillée's.

## Amendment of 11/12/2026: the festive ambiances move (wahou effects)

Veillée, Flocons, Minuit and Champagne keep their keys, palettes, faces, grounds and ornaments. What is
added is motion and shine, drawn by one shared module, `web/src/lib/particles/` (the API is documented at
the top of `particles.ts`), and mounted by `design-system/components/FxLayer.tsx`.

- **On the projected wall**, behind the photographs: twinkling stars, a shooting star and a back firework
  every 8 to 14 s (Minuit, two alive at most); slow bubbles and gold glints (Champagne); a string of fairy
  lights along the top twinkling in a slow wave, bokeh and gold dust (Veillée, the first ornament the wall
  draws: the body ornaments stay off it); snow in three depths (Flocons; the knitted frames and the jacquard
  band are not drawn, snow only). In front, when new photographs arrive: a ~3 s salvo, a rush of bubbles and a
  sheen, a light chase and a gold star burst on the photo area, a gust of flakes. The input is its own
  `detectArrivals` (`useArrivalBurst`), independent of the host's new-photo switch, behind the reveal gate and the
  challenge hold, and at most one burst every 4 s.
- **A gold shine** crosses the event's name (`GoldShine.module.css`) where the wall prints it: the welcome and
  end screens. The running wall prints no name.
- **Rules.** Only `transform` and `opacity` animate, through the Web Animations API (durations live in
  TypeScript, colours are the `--fx-*` tokens). Every live node belongs to a capped `Pool`. The level comes from
  `fxLevel`: the budget's first rung gives the decor up whole (nothing drawn), reduced motion draws a still decor
  and spawns nothing, a frozen slideshow (`intervalMs` 0) draws nothing at all, and a hidden tab pauses everything. A phone takes
  a third of the wall's caps (`GUEST_SHARE`). No canvas, no sound.
- **The midnight moment** (`web/src/features/wall/midnightMoment.ts`, `useMidnightMoment`, `WallMidnightMoment`).
  On a Minuit or Champagne wall, at 23:59:50 on 31/12 a 10 to 1 countdown, then « Bonne année » and the new year
  for 20 s (30 s in all); on a Veillée or Flocons wall, a clock from 23:59:57 on 24/12, then « Joyeux Noël » for
  15 s from 00:00 on 25/12. The instant is the wall machine's **local** time (the projector is in the room, the
  event has no time zone), read through an injected reader so the schedule is DST-independent and unit-tested on
  fixed instants. A wall opened inside the window joins it mid-way; after it, nothing. It never plays while the
  slideshow is frozen or paused, nor for another ambiance, and at level `static` the words show without
  animation or finale. A veil dims the photographs (a lighter ivory one for Champagne); a `role="status"` line
  tells a screen reader once, the visible text is `aria-hidden`. Its layer is `--z-wall-moment` (17): above the
  guestbook card, the challenge and the featured photograph, under an announcement card (18) and the controls
  (20). **Rehearsal:** open the wall with `?moment=essai` to play the whole moment once, now, wishing the next
  year; display only, nothing is sent to the server.
- **Guest phones.** The join welcome and the upload page (with « my photos ») wear a lighter ambient layer,
  `GuestFx`, at a third of the wall's caps, and the upload page plays a small burst when a photograph has been
  sent. Never on the gallery or on an admin page.
- **Stacking on the wall.** The ambient layer is painted over the wall's own ground and under the tiles. The
  scenes therefore read `--wall-layer-ground`, which the wall root sets to `transparent` while an ambient layer
  is mounted (`data-fx-ambient`): the same ground shows through, and the effects are not hidden by a layout's
  opaque background. A wall that cannot hold the decor gives it up whole at the budget's first rung, glows
  included; there is no lighter running decor in between.

## Amendment of 11/12/2026 (evening): the nine other ambiances move too

**Decision (maintainer, 11/12/2026):** the wall decor approved as mock-ups (`ambiances-jardin-wahou`,
`-soiree-wahou`, `-nuit-wahou`) is built for the nine other ambiances: EventSlide, Guinguette, Riviera, Champs
d'or, Bivouac, Cabaret, Noces, Billet doux and Sortilège. The unthemed default look therefore moves too.

- **A registry.** `web/src/lib/particles/ambiances/` holds one file per ambiance (`index.ts` is the registry,
  `types.ts` the contract): its caps per family (the mock-up's "Ce qui bouge" ceilings, halved for a still
  decor), its palette (`--fx-<key>-*` tokens), the burst cap, `createAmbient` and `fire`. `scenes.ts` names
  no ambiance; the shared effects live in `effects.ts` and the shared sprites in `sprites.ts`. A pool of a
  family the ambiance did not declare is refused.
- **Never two garlands.** An ambiance whose animated garland replaces a static one opts in with
  `hidesStaticGarland: true` (Veillée, Guinguette). While its ambient layer is mounted the wall carries
  `data-fx-garland="hidden"` and the static look is dropped (the Veillée's painted ground is anchored to its
  foot so its rows of bokeh leave); when fx is `off` (frozen wall) the attribute is gone and the static look
  returns, so the wall is never bare. The body ornaments stay off the wall in every case.
- **Not in scope.** Frame-level effects of the mock-ups that need the photo frame (halo, sheen, name shine
  variants, arrival swells) are not drawn by the layer. Two exceptions are painted by CSS on the wall root,
  never animated: the Noces carton and thin gold corners (`AmbianceFrames.module.css`, drawn only while the
  ambient layer is mounted), and the static strips of Sortilège and Billet doux, adopted as SVG nodes.

## Amendment of 11/12/2026 (late evening): phones and moments

**Decision (maintainer, 11/12/2026):** the nine ambiances also decorate the guest's phone, and every ambiance
that has a « moment » plays it, with one setting per event to switch it off.

- **Phone decor for the nine.** `GuestFx` draws the festive four with the shared `FxLayer` and the nine with
  `web/src/lib/particles/guest/` (same `AmbianceFx` contract, same pool, sprites and tokens, `unit` 1 on a
  390 x 844 stage). Ambient caps are about a third of the wall's, a send burst is at most half the wall's. The
  layer sits behind the content, `static` and reduced motion
  leave a still decor with no timer, `off` and a custom look draw nothing, a hidden tab pauses it, and the
  burst plays only when a photograph has been sent (never on the welcome). Nothing is downloaded beyond the
  bundled code. `GUEST_FX_AMBIANCES` / `hasGuestFx` still name the festive four; `hasGuestWahou` names the nine.
- **Moments.** The catalogue lives in `src/domain/slideshow/wallMoment.ts` and is mirrored in
  `web/src/lib/wallMoments.ts` (`web/src/lib/wallMoments.test.ts` reads the server's source and holds
  both to the same table, the dates included). Date-driven moments play by themselves
  at the wall machine's local midnight: New Year (Minuit, Champagne), Christmas (Veillée, Flocons), Halloween
  (Sortilège, midnight ending 31/10) and Saint-Valentin (Billet doux, midnight ending 14/02). Host moments are
  launched from the wall remote and held by the server (ADR 0023): « Tournée générale » (Guinguette), « Santé ! »
  (Riviera), « Vive les mariés » (Noces), « Lever de rideau » (Cabaret), « Le feu s'avive » (Bivouac). EventSlide
  and Champs d'or have none.
- **The setting.** `wall.momentEnabled` in the event's wall settings, default on, shown on the Appearance
  page right under the ambiance and in the wall panel, only for an ambiance with a moment; its sentence says
  what happens, when and for how long, and a link opens the wall with `?moment=essai`. Off: the wall never
  plays the moment on its own, the remote shows no button and the server refuses a launch
  (`wallRemote.momentDisabled`); `?moment=essai` still rehearses it.
- **Drawing.** Script moments (`features/wall/moments/`) use the pool and the `--z-wall-moment` rung; reduced
  motion shows the words without movement; a frozen wall plays nothing; a paused wall plays only a host moment.
- **Not built.** A sunset-hour trigger for Riviera (the host's button only), and a « cut short » button on the
  remote (the server route exists).

## Amendment of 18/12/2026: about twenty-five more families for spec 46

**Decision (maintainer, 18/12/2026, from the mock-ups of 17/12):** fifteen new designs (five table cards and
posters, five invitations, five photo-book styles) each bring their own typography, so the bundled OFL families grow
from sixteen to about forty. Principle 7 above stands unchanged: every face is bundled, never fetched,
OFL, latin and latin-ext, `font-display: swap`, and a browser downloads a face only when an element on screen uses
it. A host who never opens the print page pays nothing.

- **Where they are used.** On the web only by the host's print and invitation pages (the card, the image of an
  invitation, the preview of a book style); guests and the wall load none of them. The photo book's PDF embeds
  `.ttf` subsets from `src/infrastructure/media/fonts/`, as the three existing styles do.
- **Shared families come first.** The ones both tracks of the spec draw (Libre Franklin, Barlow Condensed,
  Bricolage Grotesque 400, Playfair Display 900) were added once, in the first PR (P0): about 36 kB (latin
  and latin-ext) per Barlow Condensed weight, 55 kB for the Libre Franklin variable file, 33 kB for the Bricolage
  400 and 35 kB for the Playfair 900 instances. Every other family arrives with the PR of the design that uses it.
- **Licences.** Each family keeps its OFL text in `web/public/licenses/OFL-<Family>.txt` (and beside the `.ttf` for
  the book); `NOTICE` lists the web families. A family with a Reserved Font Name is never shipped as a modified
  instance under that name: the book track reads each copyright line before instantiating a variable font.
- **The cost is not paid at the root.** No ambiance, the root look nor Sur mesure gains a face: the "five families"
  budget of the ambiances is untouched, and `--font-carton` and `--font-display` are unchanged.
