# ADR 0024 — The carton: a vocabulary shared by the whole guest journey, in the ambiance's face

## Status

Accepted (2026-12-02).

## Date

2026-12-02

## Context

The guest's invitation (spec 29, redone in #597) has a charm the rest of the journey lacks: a framed card with the party's
name in a serif, a double-ring medallion, a line of spaced capitals between two rules, a diamond, the host's word in italic
under a quote, answers as ring tiles, a seal, a stub. A guest who answered "Je viens" arrives on the evening at a plain
`Card`. Spec 42 wants the whole journey to be recognised: the arrival, the upload page, the guestbook, the feed, the wall,
the shared album and, more discreetly, the organiser's space.

Until then that vocabulary lived in two local stylesheets (`GuestInvitation.module.css`, `GuestRsvpBlock.module.css`) and
three local helpers, and its face was a token of its own, `--font-invitation` (Instrument Serif), which no ambiance ever
changed. Two facts make a straight reuse wrong:

- The ambiances (ADR 0010) each name a display face, and the root's has been the system sans since 8644c368. A Riviera
  evening whose invitation, arrival and wall are in Playfair Display but whose card is in Instrument Serif looks like two
  products.
- A card face is read small on a phone. Poiret One (the Cabaret's display face) has one weight and hairline strokes, and
  no italic.

## Decision

1. **The carton is seven primitives of the design system**, not a copy of the invitation's CSS: `Eyebrow`, `Ornament`,
   `Medallion`, `RingTile`, `Seal`, `Stub`, `HandNote` (DESIGN-SYSTEM.md §5). The framed sheet (border, inner rule, glow)
   is **not** one of them: it stays the invitation's own, so the other surfaces take "the light touch" (typography, eyebrow,
   diamond, medallion, tiles, seal, stub) without the frame.
2. **Its face follows the ambiance's display face.** `--font-carton`, `--font-carton-weight` and `--font-carton-italic`
   replace `--font-invitation`. Each named ambiance block restates them **literally**, equal to its own `--font-display` and
   `--font-display-weight`; a test reads each block and checks the equality. They are not `var(--font-display)`: that would
   be resolved where `[data-event-fonts]` (the host's "Polices" setting, which moves `--font-display` on the wall) can move
   it, and the carton follows the ambiance, not that setting.
3. **The root look and Sur mesure keep Instrument Serif.** The root's display face is the sans, and a sans card would
   lose what the carton is. Sur mesure could follow the faces the host chose, but its `[data-ambiance-faces]` blocks hold
   exactly four properties (`tokens.contrast.test.ts`), and a rare case does not justify loosening that rule. It can be
   reopened.
4. **The italic is the face the ambiance ships, at weight 400, with no token for the weight.** Riviera and Cabaret use
   Playfair Display's italic (Poiret One has none), Champs d'or Fraunces', Guinguette, Noces, Bivouac and Minuit Instrument
   Serif's (Bivouac's 800 would be synthesised into a heavier italic by hand). Veillée and Champagne, whose carton is
   already an italic (Fraunces', Cormorant Garamond's), take the roman of the same family as their contrast, and Flocons
   Playfair Display's italic (amendment of 09/12 to ADR 0010). Billet doux takes the same Cormorant Garamond roman as
   Champagne, and Sortilège Fraunces' roman (Fraunces' italic is declared upright, as Veillée does), amendment of 11/12. Instrument Serif's italic has a single weight.
5. **No Poiret One under `--text-lg`.** A guard (`carton.guard.test.ts`) requires every rule that sets `--font-carton` to
   set a size of `--text-lg` or more.
6. **`cqi` needs a container.** The carton's two sizes, `--text-carton-title` and `--text-carton-date` (the invitation's
   old `--text-invitation-*`, same values), read the width of the surface that declares `container-type: inline-size`;
   each has a rem floor, so the page stays readable without a container. The same guard keeps a stylesheet that reads them
   honest.
7. **A seal says what it means.** `Seal` requires a non-blank accessible name and a different glyph for a kept state
   (a check, or a heart for a "yes") and a waiting one (a clock): colour is never the only signal.

## Consequences

### Positive

- One definition of the carton, in one place, tested once; each screen's pull request is composition.
- A Riviera or Champs d'or evening reads in its own face from the invitation to the wall.
- The invitation and the answer block are rewritten on the primitives with the same look and the same tests and selectors.

### Negative

- **A network cost, stated plainly.** No new family ships, but surfaces that drew no serif now do. At the root look, the
  arrival, the upload page, the feed and the album load Instrument Serif (about 21 kB), plus its italic (about 22 kB) when a
  `HandNote` is on screen. Riviera loads Playfair Display's italic (about 23 kB), Champs d'or Fraunces' (about 42 kB),
  Bivouac Instrument Serif's italic. It is once per device, cached, and every face stays `font-display: swap`, so text
  shows at once in the fallback.
- On the root wall the carton (a serif) differs from the captions (the sans). Assumed.
- Each named ambiance now restates three more properties; a new ambiance has to restate them, and the test says so.

### Neutral

- The block that `[data-ambiance-faces]` declares is untouched.

## Alternatives considered

- **Keep `--font-invitation` for the whole carton.** One face everywhere, no cost, and a Riviera evening in two serifs. It
  makes the carton a product of its own rather than of the evening.
- **`--font-carton: var(--font-display)` in each ambiance.** Shorter, and exposed to the host's "Polices" setting.
- **Follow the Sur mesure faces.** Right in principle, wrong price today (decision 3).
- **A frame on every surface.** Rejected on the mock-ups by the maintainer ("touche légère"): a framed sheet is the invitation's
  object, and it floats badly over a wall's photograph.

## Related

- ADR 0010 (ambiances and their faces), ADR 0011 (Sur mesure).
- Spec 29 (the guest invitation), spec 42.
