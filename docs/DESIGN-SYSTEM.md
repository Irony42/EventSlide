# DESIGN-SYSTEM.md — EventSlide 2.0

The visual contract. Read this before writing any CSS or any component in `web/src`.
Companion recipe: `.claude/skills/eventslide-ui-component/SKILL.md`. Binding rules:
[CLAUDE.md](../CLAUDE.md) §3.2 and [AGENTS.md](../AGENTS.md) constraint 2.

> **Status.** The 1.0 frontend (`src/frontend`, `public/app.css`) was removed in
> `fa6e9bd`. Everything below is implemented: `web/src/design-system/` holds the tokens
> and the primitives, and all four surfaces are built on them. The contrast targets in
> §8 are enforced by a test rather than asserted here — see the end of that section,
> including the one pair that does not meet its target and why.

---

## 1. Principles, for this product

Four constraints, in priority order. When two conflict, the higher one wins.

| #   | Principle                                                                                        | What it forbids in practice                                                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | **The photo is the hero; chrome recedes.** A guest's photo is the only content with real colour. | Coloured panels behind photos, decorative gradients on the wall, borders that compete with the image, a logo on the projected surface larger than `--text-lg`.                 |
| 2   | **The guest has one thumb and a drink in the other hand, in a dark room.**                       | Targets under `var(--touch-min)`, controls in the top half of a phone screen, hover-only affordances, multi-step forms, anything requiring two hands or precision.             |
| 3   | **The wall is read from 3–10 m and runs unattended for hours.**                                  | Captions below `--text-xl`, text on a busy photo without a scrim, anything that needs a click to recover, unbounded lists, spinners that spin forever after the network drops. |
| 4   | **Celebration without noise.** Warm and quiet, not a slot machine.                               | Confetti loops, bouncing icons, more than one accent hue, emoji in system copy, exclamation marks as decoration, sounds.                                                       |

Surfaces are listed in [CLAUDE.md](../CLAUDE.md) §1. Their visual brief is one line
each: guest = one column, one primary action; host = density and keyboard; room = photo
edge to edge, no input device assumed.

**The one pictograph in the guest flow is the face of a reaction.** Principle 4 forbids
emoji in system copy — a sentence that says "Merci" with a party popper on the end — and a
reaction button is not a sentence: its face _is_ the content, the five glyphs of a closed
set (`features/guest-feed/components/ReactionBar.tsx`), recognised across a dark room in a way a word is not. The face is
`aria-hidden` and built from code points; the accessible name is a word from the copy
tables (`upload.reactionKinds`), and the pressed state is filled against hollow, so colour
is never the only signal. No other control gets one.

---

## 2. Tokens

`web/src/design-system/tokens.css` is **the only file allowed to contain a raw colour,
spacing, radius, shadow, font size, duration or easing curve.** Everything else uses
`var(--…)`; a literal `#38bdf8` in a component fails review even when it matches a
token exactly.

```css
/* web/src/design-system/tokens.css */
:root {
  color-scheme: dark;

  /* ---- Surfaces. Dark by default: the room is dark and phones are held in it. ---- */
  --surface-base: oklch(16% 0.02 265); /* page background, wall letterbox */
  --surface-raised: oklch(21% 0.025 265); /* Card, toolbar, moderation tile */
  --surface-overlay: oklch(26% 0.03 265); /* Dialog, Toast, popover */
  --surface-scrim: oklch(0% 0 0 / 0.83); /* behind wall captions, over photos */
  --surface-dim: oklch(0% 0 0 / 0.55); /* behind a Dialog, over the page */
  /* ---- Print. A material, not a panel: the paper the polaroid layout mounts a photo
         on. It is the one light ground in a dark palette, so it gets its own ink token
         rather than borrowing a text colour chosen against a dark surface. ---- */
  --surface-print: oklch(95% 0.012 85); /* polaroid mat, warm white */
  --text-print: oklch(30% 0.02 85); /* the caption written on the mat */
  --text-print-secondary: oklch(40% 0.02 85); /* the credit under it */
  /* ---- Print sheet (spec 02). Lengths are millimetres, unitless: the preview multiplies them by a
         screen millimetre, paper by a real one. Paper is white and drawn on screen only. ---- */
  --print-paper: oklch(100% 0 0);
  --print-ink-accent: oklch(
    30% 0.1 var(--accent-hue)
  ); /* the event's hue, darkened: the QR ink */
  --print-a4-w: 210;
  --print-a4-h: 297;
  --print-card-w: 105; /* A6 */
  --print-card-h: 148.5;
  --print-safe: 8;
  --print-qr-card: 40; /* sides of the QR, quiet zone included: card 4 cm, A5 7 cm, A4 12 cm */
  --print-qr-a5: 70;
  --print-qr-a4: 120;
  --print-cut-line: 0.3;
  --print-scale-card: 1;
  --print-scale-a5: 1.3;
  --print-scale-a4: 2;
  --print-type-name: 4.5;
  --print-type-title: 5.5;
  --print-type-step: 3.6;
  /* ---- Borders ---- */
  --border-subtle: oklch(30% 0.02 265); /* default hairline */
  --border-strong: oklch(54% 0.02 265); /* input rest state, focused card */
  /* ---- Text ---- */
  --text-primary: oklch(97% 0.005 265);
  --text-secondary: oklch(78% 0.015 265);
  --text-muted: oklch(64% 0.02 265);

  /* ---- Accent. One hue, and it is the one thing an event may move (§12). ---- */
  --accent-hue: 305;
  /* ---- Semantic. Fixed hues: an event's accent may not crowd them. ---- */
  --success: oklch(76% 0.16 155);
  --danger: oklch(68% 0.19 22);
  --warning: oklch(82% 0.15 85);
  /* ---- Charts (spec 44, the operator's Statistics page). Two categorical series validated on the
         dark surface, and a five-step blue ramp for the heatmap. A chart of one series uses --accent. ---- */
  --chart-1: oklch(63.6% 0.168 254); /* #338ced, the first series: photos */
  --chart-2: oklch(66.1% 0.177 44); /* #e76624, the second series: clips */
  --chart-seq-0: oklch(26% 0.03 265); /* an empty heatmap cell */
  --chart-seq-1: oklch(46.8% 0.15 258); /* ... up to --chart-seq-5, the most */
  --chart-seq-2: oklch(55% 0.162 256);
  --chart-seq-3: oklch(63.6% 0.168 254);
  --chart-seq-4: oklch(68.1% 0.142 252);
  --chart-seq-5: oklch(77.1% 0.101 251);
  --chart-bar-height: 0.625rem; /* a bar of a bar list */
  --chart-bar-min: 0.125rem; /* the shortest bar that is still seen */
  --chart-meter-height: 0.5rem; /* a gauge */
  --chart-swatch-size: 0.75rem; /* a legend key and a ramp step */
  --chart-step-width: 1.5rem; /* a step of the heatmap's legend */
  --chart-cell-radius: 0.1875rem; /* a heatmap cell, a swatch */
  --chart-cell-gap: 0.125rem; /* between heatmap cells */
  --chart-heat-gutter: 2.5rem; /* the row labels' column of a heatmap */
  --chart-hatch-stripe: 0.1875rem; /* a figure not counted yet is hatched: stripe and period */
  --chart-hatch-period: 0.4375rem;
  --chart-line-width: 2px; /* the stroke of a line chart */
  --chart-area-opacity: 0.12; /* the fill under a line */

  /* ---- Space. 4 px base. No in-between values. ---- */
  --space-1: 0.25rem;
  --space-2: 0.5rem;
  --space-3: 0.75rem;
  --space-4: 1rem;
  --space-5: 1.5rem;
  --space-6: 2rem;
  --space-8: 3rem;
  --space-10: 4rem;

  /* ---- Type. Fluid, so the phone and the projector both read well. ---- */
  --font-sans:
    'InterVariable', 'Inter', ui-sans-serif, system-ui, -apple-system, 'Segoe UI',
    Roboto, 'Helvetica Neue', Arial, 'Noto Sans', sans-serif;
  --font-display: var(--font-sans); /* the wall's display face; §12 moves it */
  --text-xs: 0.75rem;
  --text-sm: 0.875rem;
  --text-base: 1rem;
  --text-lg: clamp(1.125rem, 0.4vw + 1rem, 1.25rem);
  --text-xl: clamp(1.5rem, 1vw + 1.2rem, 2rem);
  --text-display: clamp(2rem, 3vw + 1rem, 4rem);
  --leading-tight: 1.15; /* --text-xl and --text-display only */
  --leading-snug: 1.35; /* wall captions, card titles */
  --leading-normal: 1.55; /* body */
  --tracking-tight: -0.02em; /* --text-display only */

  /* ---- Radii ---- */
  --radius-none: 0;
  --radius-sm: 0.375rem;
  --radius-md: 0.75rem;
  --radius-lg: 1.25rem;
  --radius-full: 999px;
  --wall-frame-radius: var(--radius-md); /* a framed photo's corner; §12 moves it */

  /* ---- Shadows. Elevation is the only thing shadows encode. ---- */
  --shadow-md: 0 8px 24px -8px oklch(0% 0 0 / 0.45);
  --shadow-lg: 0 24px 60px -12px oklch(0% 0 0 / 0.55);

  /* ---- The pane (§13, retired glass). A pinned bar paints --surface-raised, opaque, with a
         hairline, an inner highlight and a shadow; the sheet class reads these three. ---- */
  --pane-border: oklch(97% 0.005 265 / 0.16);
  --pane-highlight: oklch(97% 0.005 265 / 0.1);
  --pane-shadow: inset 0 1px 0 0 var(--pane-highlight), var(--shadow-lg);

  /* ---- Sheet elevation. A pane pinned over content that scrolls under it reads as a layer
         above it: a lit top rim, a shadow cast upward and a fade of the ground over what is
         about to go beneath it, all outside the box so the pane does not grow. Worn only while
         pinned (a consumer sets --sheet-lift to --elevation-sheet, and back to
         --elevation-flat when the pane is in the flow). An ambiance restates --sheet-rim (all
         of them) and --sheet-shade (the light ones, which ink instead of casting black).
         --sheet-fade is a color-mix(), so on Safari before 16.2 the whole list is invalid and
         the pane keeps its plain shadow: no elevation, nothing broken. The sheet
         draws it as a second box-shadow layer, `var(--sheet-lift, var(--elevation-flat))`. ---- */
  --sheet-rim: oklch(96% 0.022 85 / 0.45);
  --sheet-shade: oklch(0% 0 0 / 0.75);
  --sheet-fade: color-mix(in oklch, var(--surface-base) 85%, transparent);
  --elevation-sheet:
    0 -1px 0 0 var(--sheet-rim), 0 -8px 18px -4px var(--sheet-shade),
    0 -32px 28px -14px var(--sheet-fade);
  --elevation-flat: 0 0 0 0 transparent;

  /* ---- Motion ---- */
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1); /* things entering */
  --ease-in-out: cubic-bezier(0.4, 0, 0.2, 1); /* things moving */
  --ease-linear: linear; /* Ken Burns, progress */
  --duration-fast: 140ms; /* press feedback, focus */
  --duration-base: 240ms; /* dialogs, toasts, tile state */
  --duration-slow: 520ms; /* wall crossfade */

  /* ---- Layout ---- */
  --container-guest: 30rem; /* single column, phone-first */
  --container-host: 78rem; /* moderation console, admin */
  --container-workshop: 120rem; /* the event's workshops: cards, invitations, book */
  --container-settings: 48rem; /* the event's settings page: a laptop's width, fluid on a phone */
  --measure-prose: 65ch; /* the longest line of explanatory text; used where a wide page holds hints */
  --control-max: 24rem; /* the widest a date, select or number control is drawn on a wide settings page */
  --wall-safe: 4%; /* projector overscan inset */
  --wall-join-card: 36rem; /* the corner cartel (QR beside its title): declared, so layouts can reserve it */
  /* The most of the viewport a pane pinned to the bottom edge may take (the guest's upload
     composer). Past it the pane stays in the flow, because what scrolls behind a taller one
     is covered more than it is seen. A ratio, read by useOversizedPane. */
  --sticky-pane-max-share: 0.66;
  /* The narrowest a tile of a side-by-side pair may be (the guest's two pickers and the two
     option buttons above them). Below twice this plus the gap, the pair stacks instead of
     pushing the page wider than the screen. In rem, so it grows with the guest's text size. */
  --tile-min-width: 7.5rem;
  --z-wall-caption: 10;
  --z-dialog: 50;
  --z-toast: 60;

  /* ---- Targets. 44 px is the floor, not the aspiration. ---- */
  --touch-min: 2.75rem;

  /* ---- Icons. Outlined glyphs on a 16-unit grid, drawn as strokes: this is their weight,
         in the grid's own units, so every glyph in a set is the same line at any size. ---- */
  --icon-stroke: 1.5;
  /* The `Icon` set: a 24-unit grid (the wall bar and panel are read at arm's length), a touch
     heavier than the 16-unit status glyphs above, in the 20 px and 24 px sizes it is drawn at. */
  --icon-stroke-24: 1.75;
  --icon-size-sm: 1.25rem;
  --icon-size-md: 1.5rem;
  /* A button of the wall's owner bar: over a photograph, at the projector's distance. */
  --wall-bar-button: 3.25rem;
  /* The owner's settings drawer on the wall: wide enough for the visual controls, a third of a 16:9 screen at most. */
  --wall-panel-width: 27.5rem;
  /* A chosen tile, chip or swatch is the accent at this share over a raised surface
     (`color-mix(in oklch, var(--accent) var(--selected-tint), var(--surface-raised))`), written where it
     is used so that the event's own accent and ambiance reach it. --text-primary keeps its 7:1 on
     it; the accent edge and a check glyph say it too: never the tint alone. */
  --selected-tint: 20%;
}

/* The accent, derived wherever a hue is in force. Two selectors, one rule — see §12:
   a custom property that references another is resolved on the element it is declared
   on, so `:root` alone would freeze the palette at the product's own hue. */
:root,
[data-event-accent] {
  --accent: oklch(72% 0.17 var(--accent-hue));
  --accent-strong: oklch(64% 0.19 var(--accent-hue)); /* hover / pressed */
  --accent-contrast: oklch(18% 0.02 var(--accent-hue)); /* text on top of --accent */
  --focus-ring: 0 0 0 3px oklch(72% 0.17 var(--accent-hue) / 0.65);
}

/* The two per-event choices that are a closed set rather than a number (§12). */
[data-event-fonts='serif'] {
  --font-display:
    ui-serif, Georgia, 'Iowan Old Style', Cambria, 'Times New Roman', serif;
}
[data-event-frame='square'] {
  --wall-frame-radius: var(--radius-none);
}
[data-event-frame='round'] {
  --wall-frame-radius: var(--radius-lg);
}
```

Rules for changing this file:

- Add a token for a new **role**, never for a new shade. A fifth grey between
  `--surface-raised` and `--surface-overlay` is a rejected change.
- Derive states by moving lightness only, same hue and chroma: `--accent-strong` is
  `--accent` at `64%` instead of `72%`.
- No `!important` (one exception, §7), no `:root` overrides in a feature folder, no
  second token file.
- The only custom properties set from JavaScript are the ones that are genuinely
  **computed**, and every one of them is a duration, a position or an angle — never a
  colour, a size or a spacing. Today: `--progress-value`, and on the wall
  `--wall-kenburns-duration` (§7), `--wall-transition`, `--wall-drift-duration` (the
  filmstrip's travel, timed from the slide interval), `--wall-tilt` (a polaroid's
  angle, derived from the photo id so two projectors agree) and `--accent-hue` (§12 —
  an angle, which is the whole reason an event's colour can be one number). Everything
  else is static CSS.

---

## 3. Why `oklch`

`oklch(L C H)` separates perceptual lightness (`L`) from chroma and hue.

| Consequence                                                                 | Why it matters here                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `L` tracks apparent brightness, unlike HSL's `l` or a hex value.            | One `--text-secondary` at `78%` holds its apparent contrast on `--surface-base` (16%), `--surface-raised` (21%) and `--surface-overlay` (26%). Under hex, 1.0 ended up with four "light text" greys (`#cbd5e1`, `#e2e8f0`, `#94a3b8`, `#f8fafc`) because none looked right on every panel. |
| Lightness changes do not shift hue, and chroma is independent of lightness. | Hover and pressed states are one number from the base token; darkening a hex purple desaturates it, so 1.0 would have needed a hand-picked second colour.                                                                                                                                  |
| Wide-gamut ready.                                                           | The projector may be a wide-gamut panel; `oklch` addresses colours outside sRGB without rewriting the palette.                                                                                                                                                                             |

Decision: **no hex fallback layer.** `oklch` ships in Chrome 111+, Safari 15.4+ and
Firefox 113+, and the browsers in scope are evergreen; a duplicated fallback palette is
exactly the drift this section prevents. If that requirement changes, the fallback goes
in `tokens.css` behind `@supports not (color: oklch(0% 0 0))`, nowhere else.

---

## 4. Typography

> **Body text only.** The display, carton, print and book faces shipped since ADR 0010 are listed in
> [FONTS.md](FONTS.md). What follows is about `--font-sans`, which still downloads nothing: `InterVariable` and
> `Inter` resolve only to a font the machine already has: the Inter files of this tree are declared as
> `Inter Print`, for the printed cards.

**Face: the system UI face, through a stack.** `--font-sans` names `InterVariable` and
`Inter` first, so a machine that happens to have Inter installed uses it; everything else
resolves to `ui-sans-serif` / `system-ui` — Segoe UI on Windows, SF on Apple, Roboto on
Android. Nothing is downloaded, and no CDN: the `helmet` CSP forbids a remote `<link>` and
a venue's Wi-Fi would drop it anyway.

**Bundling Inter is still the right change, and it is not free.** A latin + latin-ext
variable `woff2` is on the order of 100 KB, against an initial JavaScript bundle measured
at 245 KB — so one face is roughly 40% of what a guest downloads today, on the surface
whose whole design constraint is a saturated access point. That is a decision with a
number attached, and it belongs in a change of its own rather than inside a theming point.
Whoever makes it needs the two notes the old block got right:

- Subset **latin + latin-ext**: French needs `é è ê à â ç î ï ô ù û œ` and the narrow
  no-break space; a `latin`-only subset drops `œ` and falls back mid-word.
- `font-display: swap`, so the stack above renders first and nothing waits on a font.

Until then, two rules that hold either way:

- The fallback stack is load-bearing, because for body text it is the _only_ stack.
- `font-variant-numeric: tabular-nums` on every counter (queue, quota, progress), so
  digits do not reflow as they change.

| Token            | Size     | Leading                               | Used for                          | Minimum surface                                                       |
| ---------------- | -------- | ------------------------------------- | --------------------------------- | --------------------------------------------------------------------- |
| `--text-xs`      | 12 px    | `--leading-normal`                    | Badge text, timestamps            | host only                                                             |
| `--text-sm`      | 14 px    | `--leading-normal`                    | Field help, secondary labels      | guest, host (never on the wall)                                       |
| `--text-base`    | 16 px    | `--leading-normal`                    | Body, inputs, button labels       | all — never below 16 px on an `<input>`, iOS zooms the page otherwise |
| `--text-lg`      | 18–20 px | `--leading-snug`                      | Card titles, guest primary copy   | guest, host                                                           |
| `--text-xl`      | 24–32 px | `--leading-tight`                     | **Wall caption floor**            | room                                                                  |
| `--text-display` | 32–64 px | `--leading-tight`, `--tracking-tight` | Join code, event name on the wall | room                                                                  |

Projector minimums, non-negotiable: nothing below `--text-xl` on `/e/:slug/display`,
join code and event name at `--text-display`, captions under 40 characters per line.

**`--font-display` is the wall's display face, and it is a role rather than a second
family.** It resolves to `--font-sans` until an event's theme moves it (§12), and on the
wall it draws the caption text shared by every layout that prints one (`SlideCaption.module.css`); the host's console
uses it for previews and a few headings. The event name on the invitation (`WallEmptyState.module.css`) is in
`--font-carton`, below. Not the join code — that is transcribed character by
character from across a room, and a host's taste is not worth a `1` that could be an `l`
— and not the credit under a caption, because a pairing is two faces doing different
jobs rather than one face applied to everything.

**`--font-carton` is the face of the carton, and it is not `--font-display`.** The root look's display face is the sans (since 8644c368), a card is a serif, so the root and Sur mesure restate Instrument Serif and each named ambiance restates its own display face and weight literally (Riviera Playfair Display, Champs Fraunces, Bivouac Bricolage Grotesque 800, Cabaret Poiret One, Guinguette and Noces Instrument Serif). The italic is the one the ambiance ships (Riviera and Cabaret Playfair, Champs Fraunces, the others Instrument Serif), never synthesised. See ADR 0024 for the cost of the faces.

---

## 5. Primitive catalogue

`web/src/design-system/components/`. Check for a primitive before writing one — a
fourth bespoke button is how a design system dies. Each is a `.tsx` plus a colocated
CSS Module, `forwardRef` if focusable.

Class names are joined with `cx(styles['a'], cond && styles['b'], className)` from
`web/src/design-system/classNames.ts`, and nothing else: a CSS Module class is
`string | undefined`, so a template literal prints the word "undefined" into the
attribute, and every primitive's `className` prop accepts `undefined` for the same
reason. `classNames.guard.test.ts` fails on the old spellings.

| Primitive        | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Accessibility requirement it carries                                                                                                                                                                     |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`         | Every action. Variants `primary` \| `secondary` \| `ghost` \| `danger` \| `seal`; sizes `sm` \| `md` \| `lg`; `loading`. `seal` is the guest's send action and the way in (joining, opening a shared album, the rehearsal's photo, signing in, confirming a new account, the invitation's link to the wall): a gradient edge in the accent and a seal holding `icon`, the glyph of what it does, no slab of colour. A link that leads where a seal would act renders `SealFace`. With nothing to send it is drawn waiting (neutral edge, dotted seal), never faded; `progress` (0 to 1) fills its edge and seal while `loading`. | Real `<button type>`. `loading` sets `aria-busy` and keeps the label — a spinner-only button announces nothing. `disabled` when loading. Never `outline: none`.                                          |
| `Icon`           | One glyph of a closed set (`IconName`), drawn inline on a 24-unit grid; `sm` 20 px, `md` 24 px.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `aria-hidden` always: the button or text beside it is the name. `currentColor`; no sprite, no icon font, no remote file. A new glyph is a new entry of the set.                                          |
| `Tooltip`        | The name of an icon-only control, with its key, shown on hover and on keyboard focus.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `role="tooltip"` + `aria-describedby`; no transition; the accessible name stays the control's `aria-label`.                                                                                              |
| `IconButton`     | Icon-only affordance (close, delete, next).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `aria-label` is required by the type, not optional. Hit area ≥ `var(--touch-min)` even when the glyph is 16 px. Icon is `aria-hidden`.                                                                   |
| `Field`          | Label + control + help + error wrapper.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Renders `<label for>`, wires `aria-describedby` to help text and `aria-invalid` + `role="alert"` to the error. Placeholder is never a label.                                                             |
| `TextInput`      | Single-line text, join code, e-mail.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `font-size: var(--text-base)` minimum, correct `inputMode` / `autoComplete`; error state is border **and** text, never border alone.                                                                     |
| `Textarea`       | Photo caption.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Auto-grow without losing caret position; character counter is `aria-live="polite"`, not a bare `<span>`.                                                                                                 |
| `Card`           | Grouped content on `--surface-raised`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | A card is a `<section>` or `<article>` with a heading, or it is a `<div>` with no interactive behaviour. A clickable Card is forbidden — put a Button or a link inside it.                               |
| `Dialog`         | Confirmations, join-code entry, photo detail.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Native `<dialog>` with `showModal()`: focus trap, `Escape`, `aria-labelledby`, focus returned to the opener. Replaces every `window.confirm` from 1.0.                                                   |
| `Toast`          | Transient result of an action.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `role="status"` (`role="alert"` for failures), `aria-live` region mounted once at the app root; never the only place an error appears, since it disappears.                                              |
| `Spinner`        | Indeterminate wait.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `aria-hidden` always — the surrounding element owns `aria-busy` or the live-region text. Never the sole content of the wall.                                                                             |
| `EmptyState`     | Zero-item state with the next action.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Heading + one sentence + at most one Button. Must exist for every list; 1.0 shipped no empty states and the moderation console looked broken before the first photo.                                     |
| `Badge`          | Photo status, role, count.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Status is text plus an icon, never a coloured dot alone (§8).                                                                                                                                            |
| `Notice`         | A status glyph and its sentence. `tone`; `variant` (required) `boxed` \| `inline`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Glyph `aria-hidden`, shape per tone: colour is never the only signal (§8). `role="alert"` for a failure to hear now, `"status"` when polite, none for static text.                                       |
| `Progress`       | Upload progress, event quota.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `role="progressbar"` with `aria-valuenow/min/max`, plus a text percentage in an `aria-live="polite"` region. Width comes from `--progress-value` (computed, so inline).                                  |
| `VisuallyHidden` | Text for assistive tech only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Clip technique, not `display: none`; stays focusable when it wraps a skip link.                                                                                                                          |
| `PageTitle`      | The name of the page in the browser tab: `<title>` + the product.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Hoisted to the head by React; one per address, declared in the route table (`titled(...)` in `router.tsx`) from `text.titles`, and never content — no event name, no token (WCAG 2.4.2).                 |
| `Async`          | Waiting, failed with a retry, empty or answered: the one switch over a `useLoader` result.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | The wait is a labelled `role="status"`, the failure a `role="alert"`; only an empty list is empty, no answer yet renders nothing.                                                                        |
| `Pending`        | The wait of a screen that keeps its own switch: a spinner and its label.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | A `role="status"` whose text is the label. Prefer `Async`.                                                                                                                                               |
| `LoadFailure`    | A read that failed: the sentence and a retry, never an empty list.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `role="alert"`; `as` is the heading level, one below the card that holds it.                                                                                                                             |
| `Stack`          | Vertical/horizontal rhythm with `gap`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Renders a plain element with no ARIA. One screen (`JoinPage`) uses it; the others lay themselves out in their own CSS Module.                                                                            |
| `Logo`           | EventSlide's logo, inline SVG on the `--brand-*` tokens: `variant` lockup or mark; `tone` auto (follows `color-scheme`), on-dark or on-light.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | An image named « EventSlide » (the brand, never translated); `decorative` hides it beside words that already say the name. Product screens only, never the guest's pages or the wall.                    |
| `Garland`        | The large animated garland of the sign-in page, with the pointer « breeze ».                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `aria-hidden`. Fall and sway only inside `prefers-reduced-motion: no-preference`; the breeze reads the preference too. No inline style: CSP `style-src 'self'`.                                          |
| `Eyebrow`        | The line over a title: spaced capitals in the event’s colour between two short rules (the carton’s eyebrow). `size` `sm`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `xl` (the wall).                                                                                                                                                                                         | A plain `p`; the rules are pseudo-elements, so only the words are read. Not a heading: a page that wants its title read as one puts the words in its own `h1`.                                                                |
| `Ornament`       | A line, a diamond, a line: the rule between a card’s head and its details.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `aria-hidden`: decoration.                                                                                                                                                                               |
| `Medallion`      | The party’s initials in a double ring, or the host’s logo, or a glyph; `size` `md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `sm`. A logo that does not load leaves the initials.                                                                                                                                                     | Decoration (`aria-hidden`) when no `label` is given, because the evening’s name is read beside it; with a `label` it is a named image (the logo’s `alt`, or `role="img"` on the ring).                                        |
| `RingTile`       | A glyph in a ring over a word. Two forms: `button` (`pressed` sets `aria-pressed` and fills the ring) and `as="label"` over an `<input>` the caller passes as `control` (the photo gestures).                                                                                                                                                                                                                                                                                                                                                                                                                                    | Keeps the role of the element that carries it (`button`, or `label` + `input`), the word is the name, the glyph is hidden; target ≥ `--touch-min`, focus ring on the label form through `:focus-within`. |
| `Seal`           | A state drawn: `done` a full disc (check, or a heart for a "yes"), `pending` a dotted ring and a clock; `size` `lg`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `sm`.                                                                                                                                                                                                    | `name` is required and not blank (it throws): `role="img"` with an `aria-label`. The glyph differs with the state, so colour is never the only signal (§8). It draws `Icon`, never `StatusIcon` (`statusIcon.guard.test.ts`). |
| `Stub`           | The stub torn from the card: a dashed edge, the lines centred, the first one heavier. `as` `list` (default)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `paragraph`.                                                                                                                                                                                             | A `ul` of items, or a `p` a line: pick by what the lines are.                                                                                                                                                                 |
| `HandNote`       | A word written by hand: the carton’s italic (`--font-carton-italic`, always 400) under an opening quote. `size` `md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `xl`.                                                                                                                                                                                                    | The quote is CSS (`open-quote`, `quotes: auto`) with an empty alternative: a screen reader reads the words and no mark. The words are text, never markup.                                                                     |

The seven primitives `Eyebrow`, `Ornament`, `Medallion`, `RingTile`, `Seal`, `Stub` and `HandNote` are the **carton**, the vocabulary of the guest's invitation shared by every surface that wants its charm (spec 42, ADR 0024). They wear the event's colour and a face of their own, `--font-carton` (its weight `--font-carton-weight`, its italic `--font-carton-italic`, always 400): Instrument Serif at the root and in Sur mesure, the ambiance's own display face in each named ambiance, **whatever the host's "Polices" setting says** (§4). Sizes are `--text-carton-title` and `--text-carton-date`, in `cqi`: the surface that uses them declares `container-type: inline-size`. Poiret One (Cabaret) is never set under `--text-lg`. `carton.guard.test.ts` holds the three. The framed sheet (`.carton` of `GuestInvitation.module.css`) is not a primitive: it stays the invitation's own.

A glyph beside a sentence is a `Notice`, in one of its two variants, and the call site says which: `variant` has no default. `boxed` is a block of its own, framed in the tone's colour with the ink left alone: a refused save, a disclosure the host must see. `inline` has no frame and tints the sentence itself, for a line attached to something else: the message under a field, under a progress bar. `statusIcon.guard.test.ts` fails when a feature draws a `StatusIcon` itself instead of using it; its allowlist names the few places that are not a line of text with a status (a badge, a toast, a list marker, a card or banner that carries more than one sentence, the projected wall), each with its reason.

A navigation link that should look like a control is a link dressed as one, never a `Button` that navigates: the event page's `EventTiles` is the worked example, in two sizes (`data-size="large"` for what the moment turns on, in the "Maintenant" card; `small` for the overview), with outline glyphs drawn once in `EventActionIcon` and weighted by `--icon-stroke`. A tile that moves within the page (to a panel further down) is the one that is a `<button>`, because it does not navigate. It is a feature component rather than a primitive until a second screen needs it.

Not in the catalogue, and not to be invented locally: drawers, carousels, accordions,
and tooltips on the guest surface (there is no hover on a phone).

---

## 6. Layout

| Surface  | Container                                                    | Padding                                         | Notes                                                                                                              |
| -------- | ------------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Guest    | `max-width: var(--container-guest)`, centred                 | `var(--space-4)` inline, `var(--space-6)` block | Single column, primary action in the bottom 40%. Use `100dvh`, not `100vh`, or the iOS toolbar eats it.            |
| Host     | `max-width: var(--container-host)`, centred                  | `var(--space-5)`                                | Sticky toolbar on `--surface-raised`; content scrolls under it.                                                    |
| Workshop | `max-width: var(--container-workshop)`, centred              | `var(--space-5)`                                | The cards, the invitations and the book: the event menu stays folded to its glyphs and the preview takes the rest. |
| Settings | `max-width: var(--container-settings)`, from the menu's edge | `var(--space-5)`                                | The event's settings: sections in an accordion, hints held to `var(--measure-prose)` so a line stays readable.     |
| Room     | None. Full viewport on `--surface-base`.                     | `var(--wall-safe)`                              | See below.                                                                                                         |

**Projector safe area.** Consumer projectors overscan. Every meaningful pixel —
captions, event name, QR, progress — sits inside the 4% inset (`padding: var(--wall-safe)`
on `.wall`); only the photo and its letterbox may reach the physical edge.

```css
/* moderation console (host): fixed-ratio tiles, so the grid does not
   reflow as photos of different aspect ratios stream in over SSE */
.moderationGrid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
  gap: var(--space-4);
}
.moderationTile {
  aspect-ratio: 4 / 3;
} /* thumbnail is object-fit: cover here */
```

**Mosaic wall** (room): a fixed 12-column grid with a `--tile-span` per cell, so the
layout is deterministic and a late arrival never reshuffles the wall. It is the one
layout allowed to crop (§9).

---

## 7. Motion

| What                             | Token                                                  | Property                                |
| -------------------------------- | ------------------------------------------------------ | --------------------------------------- |
| Press / focus feedback           | `--duration-fast`, `--ease-out`                        | `opacity`, `transform: scale()`         |
| Dialog, Toast, tile state change | `--duration-base`, `--ease-out`                        | `opacity`, `transform: translateY()`    |
| Queue arrival, failed upload     | `--duration-base`, `--ease-out`                        | `opacity`, `translateY`, `border-color` |
| Wall crossfade                   | `--duration-slow`, `--ease-in-out`                     | `opacity` only                          |
| Ken Burns                        | `--wall-kenburns-duration` (computed), `--ease-linear` | `transform: scale()` + `translate()`    |

### The property budget, in three tiers rather than one rule

This section said "animate `opacity` and `transform` only" and the design system's own
`Button` has transitioned `background-color` since 2.0. One of those was wrong, and it was
the sentence: the reason given for the rule is layout, and a colour is not a layout. The
rule as it actually holds, and as `motion.budget.test.ts` now enforces:

| Tier           | Properties                                                          | Where it may be spent                                                                                                                  |
| -------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Compositor** | `opacity`, `transform`                                              | Anywhere, including the wall. The frame is the GPU's, no layout and no paint.                                                          |
| **Paint**      | `color`, `background-color`, `border-color`, `box-shadow`           | A state change a reader has to notice, at `--duration-fast` or `--duration-base`. **Never on the wall**, which repaints a full screen. |
| **Layout**     | `width`, `height`, `inline-size`, `inset-*`, `margin`, `padding`, … | Nowhere. The projector runs eight hours on whatever the venue owns, and a relayout every frame is a stutter the whole room sees.       |

`backdrop-filter` is in none of the three and is no longer used at all: the glass that wore
it is retired (§13), and a test fails the build on any declaration of it.

Rules:

- **The layout tier is empty and the test says so**, across every stylesheet the app
  ships, in `transition` shorthands and in `@keyframes` bodies alike.
- **The paint tier stops at the wall, and the test says that too.** The table above is
  three rows and the first version of this budget measured one of them, which is the
  failure mode a mutation audit has already found here twice: a rule enforced by the
  paragraph that states it. `motion.budget.test.ts` now sweeps the wall's stylesheets for
  a transitioned or keyframed `color`, `background`, `border-color` or `box-shadow`.
- Decode and preload the next slide before the crossfade starts, or the fade shows a
  blank frame.
- Nothing loops on the wall except Ken Burns and the clothesline's sway — no confetti, no pulsing "live" dot. The sway is ±`--sway-angle` over `--duration-sway`, rotation only, declined in JavaScript under reduced motion and on a wall that is not advancing, and shed by both of the photographs' budget rungs.
- While an upload is in flight, `Progress` is the only moving thing on the phone.
- `will-change` is spent on the wall's own layers and nowhere else, **and that is
  mechanical**. It pins a compositing layer for the lifetime of an element, not for the
  length of an animation — which on a phone mid-encode is memory taken from the thing the
  guest is actually waiting for. `motion.budget.test.ts` fails on the declaration in any
  stylesheet outside `features/wall/`.

### What moves, and what deliberately does not

Roadmap 11.2. "Each of those is a moment where motion carries meaning — the state changed,
and here is where it came from — and everything else is where motion is noise." The second
list is the longer one, and it is the one worth keeping written down.

| Moment                                  | What happens                                                                                                                           |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| A guest presses a button                | `transform: scale(0.98)` at `--duration-fast`, already there since 2.0. A tap with no acknowledgement on slow Wi-Fi gets tapped again. |
| A photo arrives on the moderation queue | The one tile that is new fades and rises `--space-2` at `--duration-base`. Never the list, never a refetch.                            |
| An upload fails                         | The row's border goes to `--danger` over `--duration-base`, and the sentence that says why rises into place as it mounts.              |
| The wall changes slide                  | The crossfade it already had. Nothing was added.                                                                                       |

And what was left still, each for a reason that is not taste:

- **The guest's own uploads list.** It is what scrolls _under_ the upload composer, and the
  composer is a pinned pane (§13): a thumbnail travelling behind it is motion on a phone that
  is mid-encode with a request open on a venue's Wi-Fi. The
  moderation queue gets the same motion because the machine is a laptop and the cost is one
  tile per photo; the phone does not, and that asymmetry is roadmap 11.3's two machines
  rather than an inconsistency.
- **The wall, anywhere at all.** It is already scaling, decoding a clip and crossfading, and
  every wall animation there is is timed from the slideshow's own interval. There is nothing
  a slide change could say that the crossfade does not.
- **Decided tiles leaving the queue.** An exit animation means holding a removed element on
  screen, and the queue is the one list where what is on screen has to be what the server
  agreed to.
- **The undo window.** A bar draining over nine seconds would be a second moving thing on a
  screen whose job at 23:00 is to be read, and the expiry is not a decision the host makes.
- **The live-stream indicator.** A pulsing dot is on §1's forbidden list, and the `Badge`
  already carries the word.
- **The phone moderation console.** It shows one card at a time, so "which tile is new" is
  a question its layout cannot ask — an arrival there would be the whole screen moving, on
  the surface whose swipe gesture is the one thing a host must never hesitate over. It
  shares `useModerationQueue` with the desktop console and deliberately not `useArrivals`.
- **Lists in general, on any render.** A moderator working a queue is reading, not admiring.

`prefers-reduced-motion` is answered per animation, out of a closed set of three answers,
and `motion.budget.test.ts` fails on an animation that gives none: declared inside
`@media (prefers-reduced-motion: no-preference)` so the rule does not exist; declined in
JavaScript by the component (`usePrefersReducedMotion`, the wall); or replaced by the file's
own `reduce` branch (`Spinner`, which cannot simply stop moving).

**Ken Burns duration is derived, never authored.** 1.0 shipped
`animation: kenburns 20s infinite alternate linear` in `public/app.css` against a 10 s
slide interval, so every image visibly snapped back mid-slide. In 2.0 the duration is
computed in `src/domain/slideshow/` from the event's slide interval minus the
crossfade, and reaches CSS as a runtime custom property:

```tsx
// computed value -> the one legitimate use of an inline style
<div
  className={styles.slide}
  style={{ '--wall-kenburns-duration': `${durationMs}ms` }}
/>
// Slide.module.css:
// .slide { animation: ken-burns var(--wall-kenburns-duration) var(--ease-linear) both; }
```

A literal duration on a wall animation is a bug, not a style choice.

**`prefers-reduced-motion` is a health requirement, not a preference.** Vestibular
disorders and photosensitivity are real and a projected full-screen zoom is the worst
case, so under the query animation is removed, not shortened:

```css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition: none !important;
    scroll-behavior: auto !important;
  }
}
```

Transitions are `none` rather than very short: with any duration, a style just written still reads as
the old one, and what sizes by measuring (the printed cards' texts) would measure the previous size.

Slides cut instead of crossfading and Ken Burns does not run, but the slideshow still
advances — content never depends on motion. This is the only permitted `!important`.

**There is now a second reason the wall withholds those two.** Roadmap 11.3 gives the wall a
monitor that watches its own frames and gives up the ambiance's decor, then Ken Burns, and then the crossfade, on a
machine that cannot hold them — §13 has the ladder and the reason for its order. The bottom
rung arrives at the screen this query already produces: at `data-wall-budget='cut'` every
animation the wall declares is switched off, so a preference and an exhausted mini-PC end up
looking at the same wall for entirely different reasons, and only one of them is a health
requirement.

**`still` is not that screen, and saying it was is a mistake worth recording.** The two are
not the same mechanism: this query collapses `*` and the wall declines Ken Burns per layout
in JavaScript, whereas an attribute collapses exactly the selectors somebody remembered to
write — which is how the ladder shipped reaching only the spotlight while four other layouts
went on animating. `still` is a rendering of its own: the zoom and the clothesline's sway are
gone and every slide change still moves. The filmstrip's drift counts as a slide change, not
as a zoom: it went at `still` at first, and a strip that stands motionless for a slide and then
jumps one frame is a wall the room reads as frozen, for the rest of the evening since the ladder
never climbs back. It goes at `cut`, with the crossfade. What keeps the attribute honest now is mechanical:
`motion.budget.test.ts` fails on a wall stylesheet that animates and names no rung.

---

## 8. Accessibility contract

| Requirement                     | Concretely                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Touch targets                   | ≥ `var(--touch-min)` (44 px) for every interactive element on a guest surface, including the delete `IconButton` on a thumbnail. 1.0's `.delete-icon` was 28 px.                                                                                                                                                                                 |
| Focus                           | `:focus-visible` ring from `--focus-ring`, drawn once for every focusable element by `base.css` (`focusRing.guard.test.ts` fails on a module that draws it again). `outline: none` without a replacement ring fails review.                                                                                                                      |
| Semantics                       | Semantic element first. 1.0's moderation tile was a `<div role="button" tabIndex={0}>` with hand-rolled `Enter`/`Space` handling and a nested delete `<button>` — nested interactives, a fake button, and `stopPropagation` holding it together. 2.0: a `<button>` for the status toggle, a sibling `IconButton` for delete, no nesting.         |
| Page title                      | Every address names itself in `<title>` (`PageTitle`, fed from `text.titles`), so three tabs of one event can be told apart. Static and translated: never an event's name, a caption or a link's token.                                                                                                                                          |
| Images                          | Every `<img>` has meaningful `alt` or `alt=""` when decorative; so is one whose `<figcaption>` beside it already says the same words (the gallery viewer), because a screen reader would read both. A guest photo's alt is its caption and author; fallback `Photo envoyée par Léa`. 1.0 used the filename, which reads aloud as `IMG_4821.jpg`. |
| Live regions                    | Upload progress, queue counts and quota use `aria-live="polite"`; failures use `role="alert"`. One region per concern, mounted once — never one live region per photo.                                                                                                                                                                           |
| Colour is never the sole signal | The moderation tile's green/red border is paired with an icon and a word (`Publiée` / `Refusée`) in a `Badge`, so a red-green colourblind host can still work under stage lighting.                                                                                                                                                              |
| Contrast targets                | `--text-primary` on any surface ≥ 12:1; `--text-secondary` ≥ 7:1; `--text-muted` ≥ 4.5:1 and only for non-essential text at `--text-sm`+; `--accent-contrast` on `--accent` ≥ 7:1; anything on the wall ≥ 7:1 regardless of size; wall captions always sit on `--surface-scrim`, never directly on the photo.                                    |
| Keyboard                        | Full journey reachable by `Tab`; skip link to main content; `Escape` closes every Dialog; moderation supports arrow-key navigation between tiles plus single-key approve/reject.                                                                                                                                                                 |
| Language                        | `<html lang="fr">`. 1.0 shipped `lang="en"` with a French UI, so screen readers read French copy with an English voice.                                                                                                                                                                                                                          |

Verification: `web/src/design-system/tokens.contrast.test.ts` (ring 5) parses `oklch`
values straight out of `tokens.css`, converts through Oklab to linear sRGB, and fails
below the targets above; `tests/e2e/a11y/accessibility.spec.ts` runs an axe pass per
surface (ring 6).

Writing it immediately found three violations, which is the argument for having it:
`--text-muted` measured 4.27:1 on `--surface-overlay` against its own 4.5 target, and
`--border-strong` measured 2.5:1 on `--surface-base` — below WCAG 1.4.11's 3:1 floor for
a UI component's boundary, which matters because an input at rest _is_ its border.
`--text-muted` moved to 64% and `--border-strong` to 54%.

The third is recorded rather than fixed: `--accent-contrast` reaches only 5.16:1 on
`--accent-strong`, the hover state, against 7:1 at rest. It is not fixable by darkening
the foreground — `--accent-strong` sits at 64% lightness, so even pure black on it
measures 5.74:1 — so the test holds that pair to AA's 4.5 and closing the gap would mean
restyling the hover colour itself.

**Every ratio above compares two _declared_ colours, and that is a blind spot with a name.**
A translucent ground renders as neither of them: it renders as a composite against
whatever is behind it. The file says so about `opacity` on a caption and declines to model
it; the translucent glass of 3.0 to 3.2 (§13) could not decline, so `tokens.contrast.test.ts` grew a second kind of
arithmetic — encode to sRGB, blend at the declared alpha, decode — because alpha
compositing happens in gamma-encoded sRGB and measuring the blend in Oklab flatters it by
a wide margin.

Pointing that at the palette found a fourth violation, in a token that predates the
glass by two releases. **`--surface-scrim` did not deliver what this table promises**,
and roadmap 11.3 is where it was fixed. Over a bright photograph — a white dress in full
sun, which is what a black scrim is _for_ — the 55% it shipped with gave `--text-primary`
**4.36:1** and `--text-secondary` **2.38:1**, against "anything on the wall ≥ 7:1 regardless
of size". Every wall caption sits on it.

**It is 0.83 now, and that number is derived rather than chosen.** It is the lowest alpha at
which every ink the wall actually paints clears 7:1 over pure white; at 0.82
`--text-secondary` reads 6.79 and the sentence above stops being true. `--text-primary`
lands at 12.92 and `--text-secondary` at 7.04. The bar is this table's own, not a stricter
one: holding the scrim to "at least as good a ground as `--surface-overlay`", which is the
floor the retired glass tints were derived against (§13), would have asked for 0.86, and three more points of
black over somebody's photograph buys a bar the wall is not held to. The photo is the hero
(§1); a scrim may not be one point denser than legibility requires.

The cost is stated rather than hidden, because there is one. A caption plate over a bright
photograph is now nearly opaque where it used to show the picture through. Over a dark
photograph — most of an evening — 55% black and 83% black are the same picture, so the
change is invisible exactly where it was not needed and total exactly where the caption was
unreadable.

What is checked is no longer two ratios but the sentence: **every ink the wall's own
stylesheets declare is measured against every ground the wall paints under it**, the scrim
over white included. `--text-muted` on a caption fails the day somebody writes it. The one
thing that sweep cannot see is an ink painted over the photograph with no ground at all,
which `ReactionBurst` does with a floating glyph — a graphical object rather than text, and
a gap rather than a covered case.

`--surface-scrim` also stopped being two jobs in one token. `Dialog`'s backdrop had borrowed
it to dim the page behind a modal, where nothing is written and there is no contrast
contract to meet; raising the ground to carry a caption would have taken every modal on a
guest's phone nearly black to pay for text that is not on it. The dimmer is `--surface-dim`
and keeps the 0.55.

---

## 9. Wall layouts

Chosen at the screen, not on the event — there is no per-event layout setting. The
projector's URL selects one (`/e/:slug/display?layout=mosaic`, for a kiosk nobody will
touch) and the `L` key cycles from wherever that left it; absent both, the wall starts on
the domain's default. Playlist and layout rules are pure code in
`src/domain/slideshow/`; the renderer is one component per layout under
`web/src/features/wall/components/`.

| Layout                             | Crop behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Caption treatment                                                                                                                                                                                                                              | Choose it when                                                                                                                                                            |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Fullscreen Ken Burns** (default) | `object-fit: contain` on `--surface-base`. Never crops. Slow scale + pan derived from the slide interval.                                                                                                                                                                                                                                                                                                                                                                                                                  | Bottom-left, inside `--wall-safe`, `--text-xl` on `--surface-scrim`, author name at `--text-lg` in `--text-secondary`. Hidden when there is no caption.                                                                                        | One screen, seated audience, photos arriving steadily. The safe default: it respects every aspect ratio, portrait phone shots included.                                   |
| **Mosaic**                         | `object-fit: cover` — cropping is accepted, because tiles must tessellate. Faces are not detected; keep tile aspect ratios near 4:3 and 1:1 to limit damage.                                                                                                                                                                                                                                                                                                                                                               | Caption on hover is useless here (no pointer): show author only, `--text-lg`, in-tile bottom strip on `--surface-scrim`.                                                                                                                       | A busy cocktail hour with a high arrival rate — many photos visible at once, each one on screen longer than a single slide would allow.                                   |
| **Polaroid pile**                  | `cover` inside a fixed 4:5 frame with a `var(--space-3)` white mat and `--shadow-lg`; new photos land with a small rotation (± 4°, deterministic from the photo id so two projectors agree).                                                                                                                                                                                                                                                                                                                               | Caption inside the bottom mat, `--text-xl` in `--text-print`, credit in `--text-print-secondary`, truncated to two lines. The one caption on paper rather than on a scrim — and never diluted with `opacity`, which no contrast ratio can see. | Weddings and small parties where the physical-photo metaphor lands, and where arrival rate is low enough that a landing animation reads as an event rather than as noise. |
| **Filmstrip**                      | `cover` inside a 4:3 frame. Five frames across a band, plus one waiting off the right edge; the track travels exactly one frame per slide, timed from the slide interval.                                                                                                                                                                                                                                                                                                                                                  | None. A drifting caption is unreadable, and text that moves is the thing this layout is trying not to be.                                                                                                                                      | A cocktail hour where nobody is watching continuously — there is no moment to miss, because the strip is always mid-move.                                                 |
| **Collage**                        | `cover` on a fixed 4x3 of equal cells, filled in DOM order. Full from the first frame (every photo the wall holds, to a ceiling of twelve); a cell then recycles in turn.                                                                                                                                                                                                                                                                                                                                                  | None: at twelve cells a caption is a smudge.                                                                                                                                                                                                   | A room that wants many faces at once.                                                                                                                                     |
| **Split**                          | Two panes, each `contain`. Panes advance alternately so one half is always stable, and the left one reaches half a playlist back for an older upload.                                                                                                                                                                                                                                                                                                                                                                      | Caption under each pane, `--text-xl`, one line, ellipsis.                                                                                                                                                                                      | Ultra-wide screens (21:9, or two projectors edge-blended) where a single `contain` photo would leave two enormous black bars.                                             |
| **Clothesline**                    | `cover` inside a 4:5 window on a `--surface-print` mat with a deeper top border for the pin; up to five prints (three on a 4:3 or narrower screen, `(max-aspect-ratio: 3/2)`, where five are too narrow for a name; they lean half as far and sway `--sway-angle-close`) on a twine (`--clothesline-twine`), hung by `--clothespin-wood` pins that end inside the mat, never over the photograph. Tilt deterministic from the photo id (± 4°), sway ± `--sway-angle`; the newest print hangs 8% larger with `--shadow-lg`. | Caption on the mat, as the polaroid: `--text-xl` in `--text-print`, credit in `--text-print-secondary`.                                                                                                                                        | The Guinguette, though no ambiance makes it the default (ADR 0010); any garden party.                                                                                     |

All seven: the playlist window is capped and elements are recycled so an 8-hour run does
not grow — every layout's element count is bounded by its `slotCount` in
`src/domain/slideshow/wallLayout.ts`, mirrored as constants in `web/src/features/wall/components/wallLayoutMath.ts` (`MOSAIC_SLOTS`, `COLLAGE_CELLS`, …) because
the import boundary forbids joining them — and position is derived from the playlist,
never from `sessionStorage` (1.0 stored it per browser, so two projectors disagreed).
Position, not composition: the collage's _fill_ is per-screen and resets on a reload, and
no wall carries a cursor on the wire, so two projectors are only in step when they are on
the same index.

Four layouts animate beyond the crossfade, and they are not handled the same way (§7).
The polaroid's landing, the filmstrip's drift and the clothesline's sway are **declined in JavaScript**: the drift
must be, because its end frame is `translateX(-20%)` and the `base.css` collapse would
strand the band there, and the landing is because relying on a global `!important`
collapse is relying on a keyframe's end frame happening to be the resting state — true
today, one edit from false. The collage's cell arrival is the third, and it ends at the
cell's resting state, so the collapse lands exactly where the animation would have.

The drift is the only animation on the wall that runs for a whole slide, so it is timed
from the slideshow's own interval — the same rule Ken Burns follows, for the same reason
— and that interval is `0` whenever the wall is not advancing, paused included, so a held
wall stops moving rather than finishing its travel.

The layout is named on the wall element as `data-wall-layout`, which is how the visual
suite proves it photographed the layout it asked for. A slot count cannot: a filmstrip
and a mosaic can both be holding six photos.

### Where the invitation lives

The invitation (the QR, a title that says what to do, the code and where to type it) used to be
one card in a corner of every layout. It hid half a mosaic tile, cut two frames of the filmstrip
and pushed the split off centre. Each layout now gives it a place in its own vocabulary, named by
`joinSlotOf(layout)` in `web/src/features/wall/joinSlot.ts` and dressed by `JoinInvite`:

| Layout      | Slot     | Its place                                                                       |
| ----------- | -------- | ------------------------------------------------------------------------------- |
| spotlight   | `corner` | a cartel: the caption's veil, laid across, on the caption's baseline            |
| mosaic      | `tile`   | the last cell, dashed, « Votre photo ici »: five photographs, six once put away |
| collage     | `cell`   | its whole last column, kept from the first photograph on (9 photos max)         |
| polaroid    | `print`  | a fourth print, its window holding the QR; it never takes a turn or lands       |
| clothesline | `tag`    | a tag in the ticket paper, pegged at the end of the string; it never sways      |
| filmstrip   | `band`   | a ticket in the band under the strip, outside the track that drifts             |
| split       | `seam`   | a medallion in a middle column, so the two panes keep the same width            |

Three rules hold in every slot:

- **The words give way before the code.** It is `JoinQr` at the host's scale (spec 14) on a tall wall
  (measured against the screen's height and its cell on a short or 4:3 one, below), and no container
  clips it: a slot that runs short lets its words wrap. That is why the collage's block
  is the whole last column — two rows (about 650 px at 1080p, 410 px at 720p) are shorter than the QR and its words at scale 1.5.
- **The QR never moves.** No sway, no drift, no landing: a code in motion is a scan that fails.
- **The close button is the host's.** On a screen with a pointer it shows only while the pointer
  is over the invitation or the keyboard is on it (`.invite:not(:hover, :focus-within)` fades it),
  and leaves with the idle cursor too; a touch screen, which has no hover, keeps it. `Q` does the
  same from the keyboard.

#### Short screens (720p and 768p projectors, 1024x768)

Up to 850 px of height the wall sizes itself from the screen's height.

- **The invitation** takes `--wall-short-qr` (22vh, times the host's scale: about the share of the
  picture the QR has on a 1080p wall) and `--wall-short-text`, and the mission is sized down first. The
  collage's cell and the mosaic's tile are size containers: the QR takes the host's scale as far as
  the cell leaves once the words have their room, never under 17.5vh, and a larger scale never draws a
  smaller code than the usual one. In a narrow or short cell that
  carries a mission, the invitation's own sentence goes, then « your turn », then the mission's
  eyebrow. The mosaic tile stands up, QR over its words; under the challenge banner, without a
  mission, it stands side by side on a wide screen, and on a 4:3 one it drops its sentence.
  A 4:3 or 5:4 screen above 850 px (1280x960, 1280x1024) dresses the cell and the tile the same way.
- **Names.** A caption is never wider than its photograph's box: one line and an ellipsis, two lines on a
  print's mat (also on a 4:3 or an upright screen). The clothesline's prints take `--wall-short-text-small`.
  On a 4:3 clothesline the three prints size their words from their own width, give up width where
  the screen's height would not hold them, and the tag beside them keeps its words at their usual
  size under a code that stops at 27 % of the screen's width.
- **A long guestbook message** (length and line breaks) takes a wider carton and type sized from the
  height.
- **The reveal waiting screen** sizes its QR and every line of its column from the height.

On a short or a 4:3 screen the mosaic's two rows are equal; on a tall one the invitation's row grows
for its words. With the missions the tile is the whole column, and there, as in the collage's cell, a
larger QR scale grows the code alone: its words keep their usual size. The timed challenge's banner gives up both sides while the missions stand at the start
or while a notice is up top right (the notice keeps to that width and wraps, the banner stays
centred), and a card's side while one stands in a top corner; its prompt wraps rather than being cut. While the sound button is up
(spec 12), the bottom-start caption moves aside.

#### The reserved corner (spotlight only)

The spotlight is the one layout whose invitation sits in a corner, so it is the one the host's
corner choice (spec 14) moves, and the one the wall reserves room around:

- `--wall-join-card` is the cartel's declared width. A content-sized card has no footprint
  anything can reserve, which is why it is a token rather than whatever the QR measures.
- `.wall` publishes `--wall-chrome-inline-end` (or `-inline-start` and `-caption-start` for a
  start corner): `0px` normally, the card plus a `--space-6` gutter while
  `data-wall-chrome="corner"` is set. `chromeOf` sets it only for a corner slot, and stacks the
  card over the missions or the notices only for a corner slot.
- The caption reads it: the spotlight's caption keeps to what the reserved side leaves, so on a
  narrow wall (1024 px) it wraps rather than running under the cartel, and it makes way for a
  bottom-start card. Nothing is given up permanently: putting the card away removes the attribute
  and the width comes straight back.

---

## 10. Copy and tone

- **French, with correct accents.** 1.0 shipped `L'authentification a echoue` and
  `vos photos apparaitront bientot`; missing accents are a defect. Strings live in
  `web/src/lib/i18n/` — no French literal in a component.
- **Vouvoiement everywhere, admin included.** Decided once: wedding guests span every
  age, and mixing registers between screens reads as sloppy. Do not reopen per feature.
  It holds in Italian (`Lei`; a control stays the bare imperative, `Riprova`) and in Spanish
  (`usted`; a control is an infinitive), in the consoles, the printed cards, the mails and the bot
  as much as on the guest’s pages (`formalAddress.guard.test.ts`).
- **Sentence case**, and at most one exclamation mark per surface — reserved for the
  confirmation a guest sees once.
- **An error says what happened, then what to do next**, and never shows a status code.
- Narrow no-break space before `? ! : ;` and inside `« »`; `’` not `'`.

| Context                | Bad                                                                                                           | Good                                                                                                                         | Why                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Login failure          | `L'authentification a echoue. Veuillez verifier vos identifiants.` (1.0)                                      | `Identifiants incorrects. Vérifiez l’adresse e-mail et le mot de passe.`                                                     | Accents; names the two fields to check instead of "your credentials".                                     |
| Upload failure         | `L'envoi a échoué. Veuillez réessayer.` (1.0)                                                                 | `Photo non envoyée : la connexion s’est interrompue. Touchez « Réessayer », la photo est conservée.`                         | Says why, says the next action, and removes the fear of having lost the photo.                            |
| Upload confirmation    | `Merci pour vos photos !` + `L'envoi a bien fonctionne, vos photos apparaitront bientot dans la salle.` (1.0) | `Merci, vos photos sont envoyées.` + `Elles passeront à l’écran après validation par les organisateurs.`                     | Sets the moderation expectation, which 1.0 hid; accents fixed.                                            |
| QR / join screen       | `Scannez ce QR Code pour envoyer vos photos !` (1.0)                                                          | `Scannez pour envoyer vos photos.`                                                                                           | Shorter at 5 m; no exclamation inflation; "QR Code" is redundant next to a QR code.                       |
| Quota reached          | `Erreur 413 : Payload Too Large`                                                                              | `L’espace photos de cet évènement est plein. Prévenez les organisateurs.`                                                    | No status code; gives the guest an action they can actually take.                                         |
| Wrong file type        | `Type de fichier invalide`                                                                                    | `Ce fichier n’est pas une photo. Choisissez un JPEG, un PNG ou un HEIC.`                                                     | Lists what is accepted, which is the only useful part.                                                    |
| Delete confirmation    | `window.confirm('Supprimer définitivement photo-123.jpg ?')` (1.0)                                            | Dialog: `Supprimer cette photo ?` / `Elle disparaîtra de l’écran et ne pourra pas être récupérée.` / `Supprimer` · `Annuler` | A filename means nothing to a host; states the consequence; a real Dialog is styleable and focus-managed. |
| Moderation empty state | `Aucune donnée`                                                                                               | `Aucune photo en attente. Les nouvelles photos arriveront ici automatiquement.`                                              | Explains that the screen is working and that no refresh is needed.                                        |
| Wall, no photos yet    | _(blank black screen — 1.0)_                                                                                  | `En attente des premières photos.` + join code at `--text-display`                                                           | The wall doubles as the invitation while it is empty.                                                     |

---

## 11. What not to do

| Do not                                                                             | Because                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add Bootstrap or any CSS framework                                                 | 1.0 pulled `bootstrap@5.3.3` from jsDelivr in `index.html` and then fought it with 186 lines of `!important` overrides in `public/app.css`. The primitives in §5 are smaller than the overrides were. |
| Load anything from a CDN — `<script>`, `<link>`, a font, an icon set               | The `helmet` CSP forbids it and a venue's Wi-Fi will drop it mid-event. Bundle it.                                                                                                                    |
| Write utility-class soup (`className="d-flex flex-wrap gap-2 mb-3 p-3 rounded-3"`) | Real 1.0 line. Layout intent becomes unreadable and untestable; use `Stack` or a CSS Module.                                                                                                          |
| Use `style={{ … }}` for a static value                                             | Real 1.0 line: `style={{ background: 'rgba(0,0,0,0.2)' }}`. Inline style is only for a computed value — `--progress-value`, `--wall-kenburns-duration`, a grid position, a transform.                 |
| Add a fourth bespoke button                                                        | `Button` has five variants and three sizes. If your action does not fit, the action is wrong or the variant belongs in `Button`.                                                                      |
| Add a shade that duplicates an existing role                                       | `#cbd5e1`, `#e2e8f0`, `#94a3b8` and `#f8fafc` all coexisted in 1.0 as "light text". Three text tokens is the whole budget.                                                                            |
| Ship a screen without empty, loading and error states                              | They are the states people actually hit at an event, and 1.0 shipped none of them.                                                                                                                    |
| Encode meaning in colour alone, or add a second accent hue                         | See §8; and one accent, used sparingly, is what keeps the photo the hero.                                                                                                                             |
| Write `backdrop-filter`, a blur radius or a translucent pane in a component        | §13. The glass material is retired: panes are opaque `--surface-raised`, and a test fails the build on any `backdrop-filter`.                                                                         |

---

## 12. Per-event theming

> **Ambiances (ADR 0010).** A theme also names an ambiance: a closed pack of surfaces, inks, faces,
> a photographed ground and ornaments. **Since 29/10 the root look is EventSlide again**, the violet
> of 3.0 (the listing in section 2 is its `:root`), over a soft static aurora; the Guinguette,
> Riviera, Champs d'or, Bivouac, Cabaret, Noces, the four festive ones (Veillée, Flocons, Minuit,
> Champagne; amendment of 09/12 to ADR 0010) and the two of 11/12 (Billet doux, Sortilège) are `[data-event-ambiance]` blocks in
> `tokens.css`, each measured on its own by `tokens.contrast.test.ts` and
> `scripts/ambianceGround.test.ts`. The primary action is the lavender at the root and kraft in the
> Guinguette. See [ADR 0010](adr/0010-event-ambiances.md); the sections below predate it.
>
> **Sur mesure (ADR 0011).** One more ambiance is the host's own: a polarity (`data-ambiance-ground`
> light or dark), a **ground hue** and the faces of one of the others (`data-ambiance-faces`). Two blocks
> in `tokens.css` derive every surface, border, ink, scrim, wall card, QR plate and focus
> ring as `oklch(L C var(--ground-hue))` at fixed lightness and low chroma (0.004 to 0.03); the dark
> block's accent is the root's derivation, the light block's the Noces' (40%, a white label), and the
> light block restates the semantic colours darker. No photograph and no ornament by default: the
> ground is the surface colour, or the host's venue photograph under the polarity's worst-case coat.
> The proof is a sweep, not a runtime check: both polarities at 25 ground hues (15 degrees, 0 to 345
> and 359) crossed with every accent hue on the same grid and the block's default, in
> `tokens.contrast.test.ts`, and the venue-photo bound at every ground hue in
> `scripts/ambianceGround.test.ts`. A tone that fails at one hue is changed in `tokens.css`, never
> relaxed in a test.

Roadmap 2.2. A host gives one event a look: an **accent hue**, a **font pairing** and a
**frame style**. A wedding
in rose and a corporate launch in a company blue should not look like the same product, and
before this they did.

### The one degree of freedom

An event moves **`--accent-hue` and nothing else** of the colour system. Lightness and
chroma stay where §2 put them, so the palette a hue produces is a function — which is what
makes "can the room read this" answerable before it is stored, and what makes it impossible
for a host to choose an unreadable lightness. There is no per-event surface colour, no
per-event spacing, no second accent.

That is also why no colour crosses the wire. An angle does, and `tokens.css` turns it into
three colours, so §2's rule — one file holds every raw value — survives the feature that
was most likely to break it.

### Where the rule lives

**In the domain, not here.** `src/domain/events/eventTheme.ts` decides which hues are
allowed and returns a `DomainError` for the ones that are not; a stylesheet cannot refuse
anything, it can only render badly. The rule is three checks:

| Check                                              | Bar   | Why                                                                       |
| -------------------------------------------------- | ----- | ------------------------------------------------------------------------- |
| `--accent-contrast` on `--accent`                  | 7:1   | §8's target for the label on every primary button                         |
| `--accent-contrast` on `--accent-strong`           | 4.5:1 | §8's recorded concession: 7:1 is unreachable at 64% lightness, at any hue |
| Distance from `--success`, `--danger`, `--warning` | 30°   | Otherwise "press this" and "that went wrong" are one signal at ten metres |

A refusal names what was broken and by how much, and the host is told rather than
silently moved to a colour they did not pick — a host who sees an unasked-for colour
cannot tell whether the form saved.

Two things are checked here rather than there, because they are properties of the
stylesheet: `tokens.contrast.test.ts` sweeps the whole hue circle against the real
declarations, and `eventThemeContract.test.ts` fails if the lightness and chroma the rule
computes with ever stop matching the ones `tokens.css` declares.

### Where it is applied

On the **surface element**, as props rendered with the content they theme — never on
`:root` from an effect. Two reasons, both about a defect somebody notices:

- The host's console is deliberately **not** themed. It is one operator's tool across many
  events, and `--success`/`--danger` there are a working vocabulary rather than
  decoration. A `:root` override cannot say "these surfaces and not that one".
- A `:root` write lands _after_ React has produced a frame, so the wall would paint the
  product's violet and repaint in the host's rose on every reload, for eight hours, in
  front of two hundred people. As props there is no frame in between. Before the wall's
  first response there is nothing accent-coloured on screen either — the loading state is
  a `--text-primary` spinner on `--surface-base` — so the projector has nothing to blink.
  (The one exception is the paused glyph, which needs somebody standing at the projector
  pressing Space in the two hundred milliseconds before the playlist lands.)

`--accent` is declared for `:root` **and** for `[data-event-accent]` in one rule, and that
is a correctness fix rather than a style: a custom property that references another is
resolved on the element it is declared on, and descendants inherit the substituted result.
Declared only on `:root`, `--accent` would keep hue 305 however far down the tree
`--accent-hue` moved. This was written that way first and a Chromium end-to-end check
caught it.

### What each surface takes

| Surface | Accent | Font pairing | Frame style |
| ------- | ------ | ------------ | ----------- |
| Room    | yes    | yes          | yes         |
| Guest   | yes    | no           | no          |
| Host    | no     | no           | no          |

One deliberate exception to the Host row: the **template miniatures** on the create form
(`/admin/events/new`, `TemplateThemePreview`). Each is a small, `aria-hidden` element that
spreads `themeSurfaceProps(theme, 'wall')` for the template it sits beside, so the host sees the
accent, the heading face and the photo corners a template would give _before_ choosing it. The
attributes sit on that element only — the console around it stays unthemed — and the panel in the
miniature is painted `--surface-raised`, like every pane.

**The pairing costs zero bytes, and that is the decision rather than a happy accident.**
There is no CDN here (§11) and the CSP forbids one, so a downloaded face means a bundled
one. §4 is the number: nothing is bundled today, a latin + latin-ext variable `woff2` runs
about 100 KB, and a _pairing_ is two of them — roughly 200 KB against an initial JavaScript
bundle of 245 KB, paid by a guest on a saturated access point for a display face their
screen is not large enough to show off.

So both pairings are built from faces the device already has: the system UI stack for body
text, and a system serif for display type. `ui-serif` first, then Georgia and the faces a
desktop actually has. What that buys is real on a projector at `--text-display` and
nothing at all on a phone, which is exactly why the pairing is applied to the wall and not
to the guest. What it costs is that two machines may render the same wedding in two
different serifs — accepted, because the alternative is 200 KB on the one surface this
product cannot afford to slow down.

Two pairings and not four, for the same reason: a third would have to be a bundled family
or a stack that silently resolves to the sans on half the machines it meets.

The frame style moves `--wall-frame-radius`, consumed by the three layouts that draw a
frame: the mosaic's tile, the filmstrip's frame and the collage's cell. The spotlight and
the split `contain` a photo against black and draw none. The polaroid is untouched on
purpose — that layout _is_ a frame style, and its mat is a material (§2) rather than a
corner.

### The default

An event that chose nothing renders **the DOM that shipped**: no attribute, no inline
style, no theme block matching. Not "the default values on the element" — nothing. That is
what the committed wall baselines in `tests/e2e/visual/` photograph, and why they did
not move when this landed.

---

## 13. Retired in 3.3: the glass material

EventSlide 3.0 to 3.2 drew its pinned panes (the guest's upload composer, the host's moderation
toolbar, the shared gallery's download bar) as a translucent "liquid glass": a tint, a backdrop
blur, a saturation lift, a hairline, an inner highlight and a shadow. It was retired on
30/10/2026 (see [ADR 0012](adr/0012-retire-glass.md)).

**Why.** Legibility pinned every tint to 80 to 95 % opacity, because a pane must stay readable
over the whitest photograph a guest can send. At that opacity the glass was visually
indistinguishable from the opaque surface: measured, less than 1.5 % of pixels differed across the
guest screens, and 0 % on the console pages. The host setting "Matière des panneaux" (Verre
dépoli / Surface unie) therefore did nothing a host could see, and confused them. Making the glass
visible (thinner tints, photographs under the panes) was tried and looked wrong with saturated
accent buttons on blurred colour.

**What a pane is now.** `--surface-raised`, opaque, in every state and on every machine: a
`sheet` class (`design-system/sheet.module.css`) adds only the colour, the `--pane-border`
hairline and the `--pane-shadow` (an inner highlight over `--shadow-lg`), plus the pinned lift of
`--sheet-lift`. No stylesheet may declare `backdrop-filter` (`tokens.contrast.test.ts` sweeps
every stylesheet for it), and the `--glass-*` tokens, the `data-glass` tiers, the
reduced-transparency fallback and the per-event "material" setting are gone. The contrast bars of
§8 for ink on `--surface-raised` are unchanged; they were always the stricter case.

### The wall's motion budget

What a wall gives up when its machine cannot keep up is a list in `design-system/budget.ts`, in
order (the glass blur used to be the first rung and is gone; the decor heads it since 12/12):

| Rung | What goes         | Why it is there                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | **the decor**     | The ambiance's animated decor (particles, garlands, halos, the ground under them): the one thing that is not the photographs. Without a GPU it halved the frame rate (49 to 24 on CI). Judged against a higher floor, 28 (`DECOR_MIN_FRAMES_PER_SECOND`), so it goes before the photographs are near 24; skipped on a wall that wears none. What remains is the ambiance without its animated decor (its printed garland and ground, as on a frozen wall); the moments keep their words, without particles. |
| 2    | **Ken Burns**     | Runs on every frame of every slide, so it is the largest saving. What remains is the photograph, held still.                                                                                                                                                                                                                                                                                                                                                                                                |
| 3    | **the crossfade** | A second of compositing in every eight: the cheapest thing here and the most noticeable loss, so it goes last. Slides cut.                                                                                                                                                                                                                                                                                                                                                                                  |

The wall watches its own frames (`features/wall/hooks/useFrameBudget.ts`) and the rule is one-way:
two consecutive bad windows give up one rung, and a machine that recovers does not get the effect
back, because a wall that oscillates in front of a room is worse than one that is plainly simpler.
Each rung lands on a rendering the product already ships (§7). The verdict reaches the DOM as one
attribute, `data-wall-budget` (`still` then `cut`), on the wall's root, absent while the photographs
keep their motion; the decor's rung shows as the decor's own layers going (`data-fx-ambient` absent). The guest and host surfaces have nothing left to shed since the blur went, so they run no
budget.

**The human check.** On the venue mini-PC, open `/e/:slug/display?layout=spotlight` on an event whose
playlist contains a video clip, in Chromium, with DevTools → Rendering → Frame Rendering Stats
showing, and let it run through ten slide changes. If `data-wall-budget` has appeared on the wall
element, the machine has already decided it could not hold its frames, and the value says how far
down it went.
