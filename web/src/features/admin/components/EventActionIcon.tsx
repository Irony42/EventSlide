import { cx } from '../../../design-system/classNames'
import styles from './EventActionIcon.module.css'

export type EventActionGlyph =
  | 'wall'
  | 'moderate'
  | 'remote'
  | 'settings'
  | 'album'
  | 'stats'
  | 'guests'
  | 'moderators'
  | 'guestbook'
  | 'challenge'
  | 'missions'
  | 'bestOf'
  | 'book'
  | 'share'
  | 'print'
  | 'copy'
  | 'expand'
  | 'home'
  | 'access'
  | 'appearance'
  | 'invitations'
  | 'rsvps'
  | 'announcements'
  | 'reveal'
  | 'telegram'
  | 'before'
  | 'during'
  | 'after'
  | 'external'
  | 'rehearsal'

export interface EventActionIconProps {
  readonly glyph: EventActionGlyph
  readonly className?: string | undefined
}

/**
 * The outline glyph on each of the event page's tiles and access controls.
 *
 * Drawn here, once, as paths on a 16 unit grid: there is no icon font or sprite to fetch
 * (the CSP forbids a remote one and a venue's Wi-Fi would drop it), and no library to add
 * for a handful of shapes. They are strokes rather than fills, so the weight is the one number
 * `--icon-stroke` and a tile does not need five hand-balanced silhouettes.
 *
 * Always `aria-hidden`: the label beside it is the link's accessible name, which is why
 * the glyph carries no title. It sizes from the text it sits in (`1em`), so the tile that
 * wants a bigger one sets a bigger `font-size` and nothing else.
 */
const SHAPES: Record<EventActionGlyph, string> = {
  // A screen on its stand
  wall: 'M3.5 2.5h9a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V3.5a1 1 0 0 1 1-1zM8 11v2.5M5.5 13.5h5',
  // A shield with a tick: the thing that decides what reaches the screen
  moderate: 'M8 1.8 13 3.6v4.1c0 3-2 5.1-5 6.5-3-1.4-5-3.5-5-6.5V3.6zM5.6 7.9 7.3 9.6l3.2-3.4',
  // Two sliders
  settings:
    'M2.5 5h2.65M8.25 5h5.25M2.5 11h5.15M10.75 11h2.75M8.25 5a1.55 1.55 0 1 1-3.1 0 1.55 1.55 0 0 1 3.1 0zM10.75 11a1.55 1.55 0 1 1-3.1 0 1.55 1.55 0 0 1 3.1 0z',
  // Three bars on a baseline
  stats: 'M2.5 13.5h11M4.5 13.5V8.5M8 13.5V3.5M11.5 13.5v-3.5',
  // An arrow into a tray
  album: 'M8 2v7.5M5 6.8l3 3 3-3M2.8 11v1.7a.8.8 0 0 0 .8.8h8.8a.8.8 0 0 0 .8-.8V11',
  // Two heads and shoulders
  guests:
    'M6 7.2a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8zM1.8 13.5c.4-2.4 2.1-3.8 4.2-3.8s3.8 1.4 4.2 3.8M10.6 2.6a2.3 2.3 0 0 1 0 4.4M12 9.9c1.3.5 2 1.7 2.2 3.6',
  // A person and a plus: somebody else who may decide
  moderators:
    'M6.5 7.2a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8zM2 13.5c.4-2.4 2.2-3.8 4.5-3.8 1 0 1.9.2 2.6.7M12 9.5v4M10 11.5h4',
  // A speech bubble
  guestbook: 'M2.5 3.5h11v7.5H6l-3.5 2.5z',
  // A stopwatch
  challenge: 'M8 14.2a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM8 6.6v2.8l1.8 1.2M6.3 1.8h3.4',
  // A target
  missions:
    'M8 14a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 8.4a.4.4 0 1 0 0-.8.4.4 0 0 0 0 .8z',
  // A star
  bestOf: 'M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z',
  // A bound book
  book: 'M3 2.5h8.5a1 1 0 0 1 1 1v10H4.2a1.2 1.2 0 0 1-1.2-1.2zM3 12.3a1.2 1.2 0 0 1 1.2-1.2h8.3',
  // Two links of a chain
  share:
    'M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.7.7M9.2 6.8a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.7-.7',
  // A printer with its sheet
  print: 'M4.5 6V2.5h7V6M4.5 11.5h-2V6h11v5.5h-2M4.5 9.5h7v4h-7z',
  // Two sheets, one over the other
  copy: 'M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3',
  // Four corners pulled outward
  expand: 'M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10',
  // A house: the event's home page
  home: 'M2.5 7.5 8 2.8l5.5 4.7M4 6.4v6.6a.5.5 0 0 0 .5.5h2.5V10h2v3.5h2.5a.5.5 0 0 0 .5-.5V6.4',
  // The three finder squares of a QR code and a few modules
  access:
    'M2.5 2.5h4v4h-4zM9.5 2.5h4v4h-4zM2.5 9.5h4v4h-4zM9.5 9.5h1.5v1.5H9.5zM12 12h1.5v1.5H12zM9.5 12.8h1M12.8 9.5v1',
  // A painter's palette: how the event looks
  appearance:
    'M8 14a6 6 0 1 1 6-6c0 1.5-1.2 2-2.4 2H9.8a1.3 1.3 0 0 0-.9 2.2A1.4 1.4 0 0 1 8 14zM5 7.6h.01M7 5.2h.01M10.2 5.6h.01',
  // An envelope
  invitations: 'M2.5 4h11v8.5h-11zM2.5 4.2 8 8.6l5.5-4.4',
  // A list with a tick on its first line: who answered
  rsvps: 'M2.5 2.5h11v11h-11zM5 6l1.2 1.2L8.3 5M10 6h1.5M5 10l1.2 1.2L8.3 9M10 10h1.5',
  // A handheld remote: a body, a screen dot and two buttons
  remote:
    'M5 1.8h6a1 1 0 0 1 1 1v10.4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V2.8a1 1 0 0 1 1-1zM8 5.2a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4zM6.5 8.5h3M6.5 11h3',
  // A loud-hailer
  announcements:
    'M2.5 6.5h2.5l5.5-3v9l-5.5-3H2.5zM5 9.5l.9 3.5h1.6l-.7-3M12.5 6.3a2.2 2.2 0 0 1 0 3.4',
  // An eye: what the room may see, and when
  reveal:
    'M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8zM8 9.9a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
  // A paper plane
  telegram: 'M13.8 2.4 1.9 7.2l4.2 1.6 1.6 4.4 2.2-2.6 3.1 2.2zM6.1 8.8l7.7-6.4',
  // A list with a tick: getting ready
  before: 'M7 4h6.5M7 8h6.5M7 12h6.5M2.5 4l1 1 1.7-2M2.7 8h1.8M2.7 12h1.8',
  // A spark: the evening itself
  during:
    'M8 1.8v3M8 11.2v3M1.8 8h3M11.2 8h3M3.6 3.6l2.1 2.1M10.3 10.3l2.1 2.1M3.6 12.4l2.1-2.1M10.3 5.7l2.1-2.1',
  // A heart: what is kept afterwards
  after: 'M8 13.2S2.3 9.9 2.3 6.1A2.9 2.9 0 0 1 8 4.8a2.9 2.9 0 0 1 5.7 1.3c0 3.8-5.7 7.1-5.7 7.1z',
  // A flask: the rehearsal, an experiment before the real thing
  rehearsal: 'M6.3 2.5h3.4M7 2.5v4.2L3.6 12.4a1 1 0 0 0 .9 1.5h7a1 1 0 0 0 .9-1.5L9 6.7V2.5M5 10h6',
  // An arrow leaving its box: a page that opens elsewhere
  external:
    'M9.5 2.5h4v4M13.5 2.5 7.5 8.5M11.5 9.5v3.2a.8.8 0 0 1-.8.8H3.3a.8.8 0 0 1-.8-.8V5.3a.8.8 0 0 1 .8-.8h3.2',
}

export function EventActionIcon({ glyph, className }: EventActionIconProps) {
  const classes = cx(styles['icon'], className)

  return (
    <svg className={classes} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d={SHAPES[glyph]} />
    </svg>
  )
}
