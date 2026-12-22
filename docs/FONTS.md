# Fonts

Which font families EventSlide ships, where each is drawn and what it weighs. The short rules are in
[CLAUDE.md](../CLAUDE.md) §8, the argument in
[ADR 0010](adr/0010-event-ambiances.md). Add a paragraph here when a design brings a family.

The complete list is the `@font-face` rules of `web/src/design-system/tokens.css`, with one licence each in
`web/public/licenses/` and a mention in `NOTICE`; `scripts/webFonts.test.ts` keeps the three in step. This page
explains the choices and does not name every family.

**Five OFL families ship since ADR 0010**, argued there rather than assumed. The root look's `--font-display`
is the system sans since 8644c368, so Instrument Serif (about 67 kB for both styles and both subsets) is no longer the
root's display face: at the root it is the face of the **carton** (`--font-carton`, ADR 0024: the guest's invitation at
`/i/:token`, and, from spec 42, the arrival, the upload page, the feed, the shared album, the wall's welcome card and
the organiser's event header) and of the ambiances that name it (Guinguette, Noces). Bricolage Grotesque
(about 56 kB: headings and the label of a control, Bivouac's display face); the other ambiances add Playfair Display
(about 73 kB, Riviera, the Cabaret's and the Noces' headings), Fraunces (about 146 kB, Champs d'or) and Poiret One
(about 13 kB, the Cabaret's display face). **The carton follows the ambiance's display face**, not the host's "Polices"
setting; its italic (`--font-carton-italic`, always weight 400) is the one the ambiance ships: Playfair's for Riviera
and Cabaret, Fraunces' for Champs, Instrument Serif's for the rest. The root and Sur mesure keep Instrument Serif.
No new family, but a surface that did not draw a face now does: at the root look the arrival, the upload page, the feed
and the album load Instrument Serif (about 21 kB, plus 22 kB for the italic when a `HandNote` is on screen); Riviera
loads Playfair's italic (about 23 kB), Champs Fraunces' (about 42 kB), Bivouac Instrument Serif's italic. Once per
device, cached, `font-display: swap`. They live in
`web/src/design-system/fonts/`, with their licences in `web/public/licenses/`. A browser fetches a
face only when an element on screen uses it, so an event pays for its own ambiance and no other.
Body text stays on the system stack, on purpose: it is what every guest reads on venue Wi-Fi.

**Nine more OFL families draw the printed cards (spec 28)**: Anton, Bangers, Caveat, Cormorant
Garamond, Fredoka, IBM Plex Mono, Outfit, Parisienne and Shrikhand, about 570 kB for all of them.
Only the host's print page used them until the festive ambiances (amendment of 09/12 to ADR 0010): Minuit
draws Outfit and Champagne Cormorant Garamond (its italic as the display, through the upright alias
`'Cormorant Garamond Italic'`, as Veillée does with `'Fraunces Italic'`), so a guest or a wall of those two
ambiances downloads that one family and no other (Billet doux, of 11/12, draws Cormorant Garamond the same way). Their tokens
(`--pd-font-*`) and the cards' colours (`--pd-*`) sit in `tokens.css` on `[data-print-card]`, not
`:root`: they are drawn from the card's own colour, set inline on the sheet.

**Spec 46 (December 2026) takes the count to about twenty-five more families** for fifteen new card, invitation and
photo-book designs (amendment of 18/12 to ADR 0010). Same rules: OFL only, self-hosted, latin and latin-ext woff2 in
`web/src/design-system/fonts/`, one `@font-face` per face, licence in `web/public/licenses/`, a face downloaded only
when something on screen draws it. The families both tracks use are added once, in P0: Libre Franklin (variable
400-700), Barlow Condensed (500, 600, 700, and the 800 italic), Bricolage Grotesque 400 and Playfair Display 900
(single instances beside the ones already there). No `--pd-font-*` token is declared for them yet: `tokensUsed.guard`
refuses a token nothing reads, so the first design that draws a family adds its token in its own `spec46 <PR>` block.
The photo book's PDF needs `.ttf` too (`src/infrastructure/media/fonts/`, `bookFonts.ts`, instantiated statically from
variable files, Reserved Font Names read first). Every other family belongs to the PR of its design.

**A family the app already names keeps its name for the app**: a face declared as `Inter` or as a new weight of
`Bricolage Grotesque` re-set the whole app (the font stack names `Inter`, themed headings pick Bricolage at 800; CI
caught it on the 320 px host page and the guest upload pane). The print faces of those two are declared as
`Inter Print` and `Bricolage Print`; `scripts/webFonts.test.ts` maps them back to their licence and NOTICE entry.

**Three more draw the photo book's Album noir (spec 46)**: Libre Caslon Display, Libre Caslon Text (upright and
italic) and La Belle Aurore, about 150 kB of woff2 for the host's book preview only, and the same faces as `.ttf` in
`src/infrastructure/media/fonts/` for the PDF (Libre Caslon Text is a static 400 cut of google/fonts' variable font,
made with `fonttools varLib.instancer`: fontkit cannot instance). La Belle Aurore has no `ĳ`: such a caption goes
whole to Noto Serif.

**Two more draw the Planche-contact and Collection book styles (spec 46)**: Archivo Narrow (one variable-range
woff2 per subset, `font-weight: 400 700`: Google serves the same file for both weights) and Barlow (400 and 600),
about 100 kB of woff2 for the host's book preview only; the PDF reads static `.ttf` in
`src/infrastructure/media/fonts/`: Archivo Narrow Regular and Bold (static cuts of google/fonts' variable font,
`fonttools varLib.instancer`), Barlow Regular and SemiBold, and Barlow Condensed ExtraBold Italic. Barlow Condensed
(the Collection's title) has no web woff2 of its own here: the print-card track ships it, with Libre Franklin and
Playfair Display 900 (PR #790), and the book preview draws them once that is in. Barlow and Barlow Condensed have the
`ĳ` but no capital `Ĳ`: such a text goes whole to Noto Sans.

**Three more draw the Gazette book style (spec 46)**: Source Serif 4 (one variable-range woff2 per subset for the
upright, `font-weight: 400 600`, and one for the italic 400), about 130 kB of woff2 for the host's book preview
only. The PDF reads static `.ttf` in `src/infrastructure/media/fonts/`: Playfair Display Black (the masthead and
headlines), Source Serif 4 Regular and Italic (body, bylines, captions; the wght 400 / opsz 20 default instances of
google/fonts' variable fonts) and Libre Franklin Bold (the authors line), all cut with `fonttools varLib.instancer`.
Playfair Display 900 and Libre Franklin have no web woff2 of their own here: the print-card track ships them
(PR #790), and the book preview draws them once that is in (Playfair 500 to 700 are already on main). Source
Serif 4 has neither `ĳ` nor `Ĳ`: such a text, in the two-column guest-book letters too, goes whole to Noto Serif.

**One more draws the Riso book style (spec 46)**: Bricolage Grotesque, **no web font added**: its woff2 is already on
main (the ambiances' headings), and the book preview reuses it. The PDF reads two static `.ttf` in
`src/infrastructure/media/fonts/`, Regular (wght 400, opsz 12: the body) and ExtraBold (wght 800, opsz 96: the titles
and the authors line), made with `fonttools varLib.instancer` from google/fonts' variable font. Bricolage has both
`ĳ` and `Ĳ`, so the Riso book never falls back to Noto for the seven languages (`bookFonts.test.ts` checks it).
