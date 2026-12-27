import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { WallItemDto, WallLayout } from '../../../lib/api/dto'
import { aWallClip, aWallItem } from '../../../testing/renderWithProviders'
import { fr } from '../../../lib/i18n/fr'
import type { Slideshow } from '../hooks/useSlideshow'
import { classesOf, cls } from '../../../testing/classesOf'
import { WallLayouts } from './WallLayouts'
import { mosaicFit } from '../mosaicFit'
import styles from './WallLayouts.module.css'

const KEN_BURNS_MS = 8_800
const INTERVAL_MS = 8_000

/**
 * `prefers-reduced-motion: reduce`, for the layouts that animate.
 *
 * jsdom ships no `matchMedia` and the harness's stub always answers `false`, which is
 * the right default and the wrong thing to leave a motion test resting on. This flips
 * one query and nothing else; `usePrefersReducedMotion` underneath is the real one.
 */
const asksForNoMotion = (): void => {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        media: query,
        matches: query.includes('prefers-reduced-motion'),
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  )
}

const somePhotos = (count: number): readonly WallItemDto[] =>
  Array.from({ length: count }, (_unused, at) =>
    aWallItem({ id: `photo-${at}`, caption: `Photo ${at}`, authorName: 'Léa' }),
  )

/**
 * What the real hook would have on file after walking the list one step at a time up to
 * `index`: the sequential history every test below was written against, before a photo that
 * has just been published could jump the queue. The jump itself is the hook's to test
 * (`useSlideshow.test.tsx`) and the layouts' to *place* — see the cases at the end.
 */
const sequentialHistory = (items: readonly WallItemDto[], index: number) => {
  const at = (position: number): WallItemDto | null =>
    items.length === 0
      ? null
      : (items[((position % items.length) + items.length) % items.length] ?? null)
  return {
    recent: Array.from({ length: 12 }, (_, back) => ({ item: at(index - back), fresh: false })),
    upcoming: Array.from({ length: 6 }, (_, ahead) => at(index + 1 + ahead)).filter(
      (item): item is WallItemDto => item !== null,
    ),
  }
}

/**
 * A slideshow, as a layout sees one.
 *
 * The layouts render and never drive the slideshow — position, pausing and stepping all
 * belong to `useSlideshow`, which has its own tests — so the three callbacks are no-ops
 * here rather than recorded.
 */
const aSlideshow = (
  overrides: Partial<Slideshow> = {},
  items: readonly WallItemDto[] = [],
): Slideshow => {
  // `intervalMs` follows `paused`, exactly as the real hook makes it: a paused wall
  // reports no cadence. Hand-building the two independently is how a test comes to
  // prove something the running product never does — the drift-while-paused defect was
  // "covered" by a case that set `intervalMs: 0` on a wall that was not paused.
  const paused = overrides.paused ?? false

  return {
    current: null,
    next: null,
    previous: null,
    index: 0,
    intervalMs: paused ? 0 : INTERVAL_MS,
    generation: overrides.index ?? 0,
    automaticChanges: 0,
    ...sequentialHistory(items, overrides.index ?? 0),
    fresh: false,
    paused,
    locallyPaused: paused,
    pause: () => undefined,
    resume: () => undefined,
    advance: () => undefined,
    ...overrides,
  }
}

/** The one prop every case sets differently; the rest of the view is never the point. */
const renderWall = (
  layout: WallLayout,
  items: readonly WallItemDto[],
  slideshow: Partial<Slideshow> = {},
) =>
  render(
    <WallLayouts
      layout={layout}
      items={items}
      slideshow={aSlideshow({ current: items[slideshow.index ?? 0] ?? null, ...slideshow }, items)}
      kenBurnsDurationMs={KEN_BURNS_MS}
      transitionMs={null}
    />,
  )

const photoIdsOnScreen = (): readonly (string | null)[] =>
  screen.getAllByTestId('wall-slide').map((slide) => slide.getAttribute('data-photo-id'))

const photosOnScreen = (): readonly (string | null)[] =>
  screen.getAllByRole('img').map((image) => image.getAttribute('alt'))

/** The stage carrying the crossfade timing; it has no accessible identity of its own. */
const stageOf = (container: HTMLElement): HTMLElement => {
  const stage = container.firstElementChild
  if (!(stage instanceof HTMLElement)) throw new Error('the layout rendered no stage')
  return stage
}

/**
 * The element a layout declares its animation on.
 *
 * `data-motion` is how a wall layout says "run this" or "do not", instead of leaving it
 * to the reduced-motion rule in `base.css` — which collapses an animation's duration and
 * would snap a `both` keyframe to its end frame. Asserting the attribute is asserting
 * the decision; the keyframes themselves are what the visual suite photographs.
 */
const motionOf = (container: HTMLElement): string | null => {
  const node = container.querySelector('[data-motion]')
  if (!(node instanceof HTMLElement)) throw new Error('the layout declared no motion state')
  return node.getAttribute('data-motion')
}

const driftDurationOf = (container: HTMLElement): string => {
  const node = container.querySelector('[data-motion]')
  if (!(node instanceof HTMLElement)) throw new Error('the layout declared no motion state')
  return node.style.getPropertyValue('--wall-drift-duration')
}

/**
 * Whether the filmstrip's track overflows, which is what decides where it is anchored.
 *
 * A separate question from whether it is moving, and conflating the two was the bug: a
 * centred track splits its overflow across both edges, so the drift uncovered the right
 * edge at the end of every slide. jsdom lays nothing out, so the attribute is the
 * assertable form of the decision; the pixels are the visual suite's job.
 */
const stripOf = (container: HTMLElement): string | null => {
  const node = container.querySelector('[data-strip]')
  if (!(node instanceof HTMLElement)) throw new Error('the filmstrip declared no anchoring')
  return node.getAttribute('data-strip')
}

/** Every print's angle, in degrees, read off the custom property that carries it. */
const tiltOf = (container: HTMLElement): readonly number[] =>
  [...container.querySelectorAll('[data-testid="wall-slide"]')].map((print) => {
    if (!(print instanceof HTMLElement)) throw new Error('a print was not an element')
    return Number.parseFloat(print.style.getPropertyValue('--wall-tilt'))
  })

describe('WallLayouts', () => {
  it('fills every mosaic tile from the first frame instead of filling in over a minute', () => {
    const items = somePhotos(8)

    render(
      <WallLayouts
        layout="mosaic"
        items={items}
        slideshow={aSlideshow({ current: items[0] ?? null, index: 0 }, items)}
        kenBurnsDurationMs={KEN_BURNS_MS}
        transitionMs={null}
      />,
    )

    // Before a tile's first turn it shows the photo at its own position, so a host who
    // switches to the mosaic sees six photos rather than one and five holes.
    expect(photosOnScreen()).toEqual([
      expect.stringContaining('Photo 0'),
      expect.stringContaining('Photo 1'),
      expect.stringContaining('Photo 2'),
      expect.stringContaining('Photo 3'),
      expect.stringContaining('Photo 4'),
      expect.stringContaining('Photo 5'),
    ])
  })

  it('places each mosaic tile by the class of its own slot, after the shared tile class', () => {
    const items = somePhotos(8)

    render(
      <WallLayouts
        layout="mosaic"
        items={items}
        slideshow={aSlideshow({ current: items[0] ?? null, index: 0 }, items)}
        kenBurnsDurationMs={KEN_BURNS_MS}
        transitionMs={null}
      />,
    )

    // The slot class is what puts a tile at its place in the grid on the projector.
    expect(screen.getAllByTestId('wall-slide').map((tile) => classesOf(tile))).toEqual(
      [0, 1, 2, 3, 4, 5].map((slot) => [cls(styles, 'tile'), cls(styles, `slot${slot}`)]),
    )
  })

  it('changes one mosaic tile per interval, in turn', () => {
    const items = somePhotos(8)

    render(
      <WallLayouts
        layout="mosaic"
        items={items}
        slideshow={aSlideshow({ current: items[6] ?? null, index: 6 }, items)}
        kenBurnsDurationMs={KEN_BURNS_MS}
        transitionMs={null}
      />,
    )

    // A whole-wall refresh every eight seconds reads as a fault from across the room,
    // and one tile at a time is what gives each photo six intervals on screen. Derived
    // from the index alone, so two projectors on one event agree tile for tile.
    expect(photosOnScreen()).toEqual([
      expect.stringContaining('Photo 6'),
      expect.stringContaining('Photo 1'),
      expect.stringContaining('Photo 2'),
      expect.stringContaining('Photo 3'),
      expect.stringContaining('Photo 4'),
      expect.stringContaining('Photo 5'),
    ])
  })

  it('names the photo in every mosaic tile, so two projectors can be compared tile by tile', () => {
    const items = somePhotos(8)

    render(
      <WallLayouts
        layout="mosaic"
        items={items}
        slideshow={aSlideshow({ current: items[6] ?? null, index: 6 }, items)}
        kenBurnsDurationMs={KEN_BURNS_MS}
        transitionMs={null}
      />,
    )

    // Each tile's photo is derived from the index alone. Naming it is what turns that
    // claim into something observable from outside React.
    expect(
      screen.getAllByTestId('wall-slide').map((tile) => tile.getAttribute('data-photo-id')),
    ).toEqual(['photo-6', 'photo-1', 'photo-2', 'photo-3', 'photo-4', 'photo-5'])
  })

  it('shows only the tiles it can fill when the playlist is shorter than the grid', () => {
    const items = somePhotos(3)

    render(
      <WallLayouts
        layout="mosaic"
        items={items}
        slideshow={aSlideshow({ current: items[0] ?? null, index: 0 }, items)}
        kenBurnsDurationMs={KEN_BURNS_MS}
        transitionMs={null}
      />,
    )

    // Three photos at the start of the evening must not be repeated into six tiles: the
    // same face twice on one wall reads as a fault.
    expect(screen.getAllByTestId('wall-slide')).toHaveLength(3)
  })

  it('shows nothing and asks for no bytes when the mosaic has an empty playlist', () => {
    const { container } = render(
      <WallLayouts
        layout="mosaic"
        items={[]}
        slideshow={aSlideshow()}
        kenBurnsDurationMs={KEN_BURNS_MS}
        transitionMs={null}
      />,
    )

    expect(screen.queryByTestId('wall-slide')).toBeNull()
    // Not even the hidden preload: there is no next photo to prepare, and an <img> with
    // no source is a second request for the page itself in some browsers.
    expect(container.querySelectorAll('img')).toHaveLength(0)
  })

  it('hands the mosaic stage the crossfade length it was given', () => {
    const items = somePhotos(8)

    const { container } = render(
      <WallLayouts
        layout="mosaic"
        items={items}
        slideshow={aSlideshow(
          { current: items[0] ?? null, next: items[1] ?? null, index: 0 },
          items,
        )}
        kenBurnsDurationMs={KEN_BURNS_MS}
        transitionMs={0}
      />,
    )

    expect(stageOf(container).style.getPropertyValue('--wall-transition')).toBe('0ms')
  })

  it('prepares the photo the next tile will turn to', () => {
    const items = somePhotos(8)

    const { container } = render(
      <WallLayouts
        layout="mosaic"
        items={items}
        slideshow={aSlideshow(
          { current: items[0] ?? null, next: items[6] ?? null, index: 0 },
          items,
        )}
        kenBurnsDurationMs={KEN_BURNS_MS}
        transitionMs={null}
      />,
    )

    // The tile that turns next shows exactly the slideshow's next photo, so that is the
    // one whose bytes are fetched and decoded ahead of the change.
    const preload = container.querySelector('img[aria-hidden="true"]')
    expect(preload).toHaveAttribute('src', items[6]?.displayUrl ?? '')
  })

  it('renders no caption panel when the spotlight has no photo to caption', () => {
    const { container } = render(
      <WallLayouts
        layout="spotlight"
        items={[]}
        slideshow={aSlideshow()}
        kenBurnsDurationMs={KEN_BURNS_MS}
        transitionMs={null}
      />,
    )

    // A scrim with nothing written on it is a grey band across the bottom of a black
    // screen, which reads as a broken projector rather than as an empty wall.
    expect(container.querySelector('figcaption')).toBeNull()
  })

  it('stops the spotlight’s zoom the moment the host pauses the wall', () => {
    const { container } = renderWall('spotlight', somePhotos(6), { paused: true })

    // The same rule the filmstrip's drift already follows, on the other animation timed
    // from the slide interval — there are exactly two, and until now only one of them
    // stopped when the wall did. `useSlideshow` reports no cadence for a paused wall, for
    // a hidden tab and for a one-photo playlist alike, so there is one condition here
    // rather than three that can disagree.
    expect(motionOf(container)).toBe('still')
  })

  it.each<WallLayout>(['polaroid', 'filmstrip', 'collage', 'split', 'clothesline'])(
    'shows nothing and asks for no bytes when %s has an empty playlist',
    (layout) => {
      const { container } = renderWall(layout, [])

      // The first twenty minutes of an evening. Every layout has to survive them without
      // a stray <img>: an element with no source is a second request for the page itself
      // in some browsers, and the projector is the one screen nobody can go and fix.
      expect(screen.queryByTestId('wall-slide')).toBeNull()
      expect(container.querySelectorAll('img')).toHaveLength(0)
    },
  )
})

/**
 * Three prints on a dark ground, for a wedding of sixty.
 *
 * The metaphor is the feature: paper, a mat, a few degrees of turn, and a print that
 * lands rather than cuts. What has to hold is that none of it is random — two projectors
 * in one room turn the same print the same way — and that the landing goes away for
 * somebody who asked for no motion, because a projected element moving towards the room
 * is the worst case there is.
 */
describe('the polaroid layout', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('mounts three prints and names the photo on each', () => {
    renderWall('polaroid', somePhotos(8))

    expect(photoIdsOnScreen()).toEqual(['photo-0', 'photo-1', 'photo-2'])
  })

  it('changes one print per interval, so the pile reads as a placement and not a refresh', () => {
    renderWall('polaroid', somePhotos(8), { index: 4 })

    // Slot 1's turn. The other two prints are where they were at the previous slide,
    // which is what makes a new photo arriving read as an event in the room.
    expect(photoIdsOnScreen()).toEqual(['photo-3', 'photo-4', 'photo-2'])
  })

  it('shows only the prints it can fill when the playlist is shorter than the pile', () => {
    renderWall('polaroid', somePhotos(2))

    // The same face twice on one wall reads as a fault, so two photos make two prints.
    expect(screen.getAllByTestId('wall-slide')).toHaveLength(2)
  })

  it('captions each print, because a mat is exactly where a caption belongs', () => {
    renderWall('polaroid', somePhotos(3))

    expect(screen.getByText('Photo 0')).toBeVisible()
    expect(screen.getAllByText('Léa')).toHaveLength(3)
  })

  it('turns a print by an angle derived from its photo, so two projectors agree', () => {
    const items = somePhotos(8)

    const first = renderWall('polaroid', items)
    const before = tiltOf(first.container)
    first.unmount()
    const second = renderWall('polaroid', items)

    // The one visual property that would otherwise want `Math.random()`. The same rule
    // that already decides which photo lands in which slot: derived, never rolled.
    expect(tiltOf(second.container)).toEqual(before)
  })

  it('lays prints flat when the host turned the tilt off (spec 13)', () => {
    for (const layout of ['polaroid', 'clothesline'] as const) {
      const { container, unmount } = render(
        <WallLayouts
          layout={layout}
          items={somePhotos(5)}
          slideshow={aSlideshow({ current: somePhotos(5)[0] ?? null }, somePhotos(5))}
          kenBurnsDurationMs={KEN_BURNS_MS}
          transitionMs={null}
          tilt={false}
        />,
      )
      expect(tiltOf(container).every((angle) => angle === 0)).toBe(true)
      unmount()
    }
  })

  it('keeps every tilt inside the range that reads as placed rather than as fallen over', () => {
    const { container } = renderWall('polaroid', somePhotos(8))

    for (const degrees of tiltOf(container)) {
      expect(Math.abs(degrees)).toBeLessThanOrEqual(4)
    }
  })

  it('does not land a print at all for somebody who asked for no motion', () => {
    asksForNoMotion()

    const { container } = renderWall('polaroid', somePhotos(8))

    // Not a shorter landing: `base.css` collapses an animation's duration, and a
    // keyframe with `both` then snaps to its end frame instead of not running. The stage
    // declines to declare the animation, exactly as `SlideLayer` does for Ken Burns.
    expect(motionOf(container)).toBe('still')
    // The tilt is composition, not motion, and stays: three square prints in a row is a
    // grid of three, which is a layout this wall already has.
    expect(tiltOf(container).some((degrees) => degrees !== 0)).toBe(true)
  })
})

/**
 * Up to five prints pegged to a string, for the Guinguette.
 *
 * What has to hold is what the polaroid's tests hold — nothing random, a tilt that reads as
 * placed — and three things of its own: the line is never longer than what hangs on it, the
 * newest print is the one marked, and the sway is declined for somebody who asked for no
 * motion and for a wall that is not advancing.
 */
describe('the clothesline layout', () => {
  /** A 4:3 wall (1024x768): the aspect ratio's query matches, and nothing else does. */
  const onASquarerScreen = (): void => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          media: query,
          matches: query === '(max-aspect-ratio: 3/2)',
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    )
  }

  it('hangs three prints on a 4:3 screen, where five leave no room for a name', () => {
    onASquarerScreen()
    const { container } = renderWall('clothesline', somePhotos(8))

    expect(photoIdsOnScreen()).toEqual(['photo-0', 'photo-1', 'photo-2'])
    expect(container.firstElementChild).toHaveAttribute('data-prints', '3')
  })

  it('leans the three prints half as far, so their feet clear each other', () => {
    const wide = renderWall('clothesline', somePhotos(3))
    const usual = tiltOf(wide.container)
    wide.unmount()
    onASquarerScreen()
    const { container } = renderWall('clothesline', somePhotos(3))

    expect(tiltOf(container)).toEqual(usual.map((degrees) => degrees / 2))
  })

  it('still hangs every photograph in its turn on a 4:3 screen', () => {
    onASquarerScreen()
    const seen = new Set<string | null>()
    for (let index = 0; index < 8; index += 1) {
      const { unmount } = renderWall('clothesline', somePhotos(8), { index })
      const ids = photoIdsOnScreen()
      expect(ids).toHaveLength(3)
      expect(ids).toContain(`photo-${index}`)
      for (const id of ids) seen.add(id)
      unmount()
    }
    expect(seen.size).toBe(8)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const newestOnScreen = (): readonly (string | null)[] =>
    screen
      .getAllByTestId('wall-slide')
      .filter((print) => print.getAttribute('data-newest') === 'true')
      .map((print) => print.getAttribute('data-photo-id'))

  it('hangs five prints and names the photo on each', () => {
    renderWall('clothesline', somePhotos(8))

    expect(photoIdsOnScreen()).toEqual(['photo-0', 'photo-1', 'photo-2', 'photo-3', 'photo-4'])
  })

  it('changes one print per interval, so the line reads as a placement and not a refresh', () => {
    renderWall('clothesline', somePhotos(8), { index: 6 })

    // Slot 1's turn: the other four are where they were at the previous slide.
    expect(photoIdsOnScreen()).toEqual(['photo-5', 'photo-6', 'photo-2', 'photo-3', 'photo-4'])
  })

  it.each([3, 4])('hangs only the %i prints it can fill', (count) => {
    renderWall('clothesline', somePhotos(count))

    // The same face twice on one wall reads as a fault, so a short playlist is a short line.
    expect(screen.getAllByTestId('wall-slide')).toHaveLength(count)
  })

  it('never mounts more than five prints, however long the evening runs', () => {
    renderWall('clothesline', somePhotos(500), { index: 417 })

    expect(screen.getAllByTestId('wall-slide')).toHaveLength(5)
    expect(screen.getAllByRole('img')).toHaveLength(5)
  })

  it.each([
    [3, 5],
    [4, 5],
    [4, 9],
  ])('never hangs one photo twice: %i photos at slide %i', (count, index) => {
    renderWall('clothesline', somePhotos(count), { index })

    const ids = photoIdsOnScreen()
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('marks the print whose photo arrived last, whatever slot it hangs in', () => {
    const items = somePhotos(5).map((item, at) => ({
      ...item,
      createdAt: `2026-10-28T20:0${at === 3 ? 9 : at}:00.000Z`,
    }))
    renderWall('clothesline', items)

    expect(newestOnScreen()).toEqual(['photo-3'])
  })

  it('marks exactly one print, even when every photo arrived at the same instant', () => {
    renderWall('clothesline', somePhotos(5))

    // A tie keeps the first, deterministically, and two projectors agree.
    expect(newestOnScreen()).toEqual(['photo-0'])
  })

  it('keeps the earlier print when a timestamp does not parse', () => {
    const items = somePhotos(3).map((item) => ({ ...item, createdAt: 'not a date' }))
    renderWall('clothesline', items)

    expect(newestOnScreen()).toEqual(['photo-0'])
  })

  it('captions each print on its mat', () => {
    renderWall('clothesline', somePhotos(3))

    expect(screen.getByText('Photo 0')).toBeVisible()
    expect(screen.getAllByText('Léa')).toHaveLength(3)
  })

  it('puts a decorative pin on every print, hidden from a screen reader', () => {
    const { container } = renderWall('clothesline', somePhotos(5))

    const pins = container.querySelectorAll(`.${cls(styles, 'pin')}`)
    expect(pins).toHaveLength(5)
    for (const pin of pins) expect(pin).toHaveAttribute('aria-hidden', 'true')
  })

  it('turns a print by an angle derived from its photo, so two projectors agree', () => {
    const items = somePhotos(8)

    const first = renderWall('clothesline', items)
    const before = tiltOf(first.container)
    first.unmount()
    const second = renderWall('clothesline', items)

    expect(tiltOf(second.container)).toEqual(before)
    expect(before.some((degrees) => degrees !== 0)).toBe(true)
  })

  it('keeps every tilt inside the range that reads as placed rather than as fallen over', () => {
    const { container } = renderWall('clothesline', somePhotos(8))

    for (const degrees of tiltOf(container)) {
      expect(Math.abs(degrees)).toBeLessThanOrEqual(4)
    }
  })

  it('sways while the wall is advancing', () => {
    const { container } = renderWall('clothesline', somePhotos(8))

    expect(motionOf(container)).toBe('swaying')
  })

  it('holds still when the host pauses the wall', () => {
    const { container } = renderWall('clothesline', somePhotos(8), { paused: true })

    // `intervalMs` is `0` for a paused wall, and this layout follows the strip's rule: a
    // held wall stops moving.
    expect(motionOf(container)).toBe('still')
  })

  it('does not sway at all for somebody who asked for no motion', () => {
    asksForNoMotion()

    const { container } = renderWall('clothesline', somePhotos(8))

    // Declined here and not left to `base.css`'s collapsed duration, which would leave an
    // infinite animation holding whichever frame it was collapsed on.
    expect(motionOf(container)).toBe('still')
    // The tilt is composition, and stays.
    expect(tiltOf(container).some((degrees) => degrees !== 0)).toBe(true)
  })

  it('shows a clip’s poster and mounts no decoder: five slots is not a decode budget', () => {
    const { container } = renderWall('clothesline', [aWallClip({ caption: 'La première danse' })])

    expect(container.querySelector('video')).toBeNull()
    expect(container.querySelectorAll('img')).toHaveLength(1)
  })
})

/**
 * A band of photos drifting sideways, for a cocktail hour nobody is watching.
 *
 * The drift is the only animation on the wall that runs for the whole length of a slide,
 * so it is the one place 1.0's Ken Burns bug could come back: an animation with a
 * duration of its own beside a slide interval. It is timed from the slideshow's own
 * number and restarted in step with the window it moves, and both are asserted here.
 */
describe('the filmstrip layout', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('holds one frame more than it shows, so the next photo is already on the strip', () => {
    renderWall('filmstrip', somePhotos(8))

    // Five visible and one waiting off the right edge. The drift is exactly the distance
    // that turns the sixth into the fifth, which is what makes the movement continuous
    // while the DOM holds six figures all evening.
    expect(photoIdsOnScreen()).toEqual([
      'photo-0',
      'photo-1',
      'photo-2',
      'photo-3',
      'photo-4',
      'photo-5',
    ])
  })

  it('advances the whole strip by one photo per interval', () => {
    renderWall('filmstrip', somePhotos(8), { index: 1 })

    expect(photoIdsOnScreen()).toEqual([
      'photo-1',
      'photo-2',
      'photo-3',
      'photo-4',
      'photo-5',
      'photo-6',
    ])
  })

  it('wraps past the end of the playlist rather than running out of strip', () => {
    renderWall('filmstrip', somePhotos(8), { index: 6 })

    // Eight hours of one incrementing cursor. The front of the playlist follows the
    // back, so the last slide is succeeded by the first and never by a gap.
    expect(photoIdsOnScreen()).toEqual([
      'photo-6',
      'photo-7',
      'photo-0',
      'photo-1',
      'photo-2',
      'photo-3',
    ])
  })

  it('drifts for exactly one slide, never longer', () => {
    const { container } = renderWall('filmstrip', somePhotos(8))

    // The 1.0 defect was a 20s zoom beside a 10s slide, and every image visibly snapped
    // back mid-slide. There is one number here and it is the slideshow's own, so a drift
    // that outlasts its slide is unrepresentable rather than guarded against.
    expect(driftDurationOf(container)).toBe(`${INTERVAL_MS}ms`)
    expect(motionOf(container)).toBe('drift')
  })

  it('does not drift at all for somebody who asked for no motion', () => {
    asksForNoMotion()

    const { container } = renderWall('filmstrip', somePhotos(8))

    // A projected band moving continuously across four metres of wall is the worst
    // vestibular case in the product. The photos still change; only the movement goes.
    expect(motionOf(container)).toBe('still')
    expect(driftDurationOf(container)).toBe('')
    expect(screen.getAllByTestId('wall-slide').length).toBeGreaterThan(0)
  })

  it('stands still when the playlist is shorter than the strip', () => {
    const { container } = renderWall('filmstrip', somePhotos(4))

    // There is nothing to drift towards, and rotating four photos through four frames
    // would move faces around the wall for no reason at all.
    expect(motionOf(container)).toBe('still')
    expect(photoIdsOnScreen()).toEqual(['photo-0', 'photo-1', 'photo-2', 'photo-3'])
  })

  it('stands still the moment the host pauses the wall', () => {
    const { container } = renderWall('filmstrip', somePhotos(8), { paused: true })

    // A host pauses to hold a photo during a speech. The drift went on travelling to the
    // end of its slide and then held there for as long as the wall stayed paused, which
    // with the old centred track meant a tenth of the screen black in front of the room.
    // `useSlideshow` reports no cadence for a paused wall, which is the one condition
    // this reads — there is no second flag here to disagree with it.
    expect(motionOf(container)).toBe('still')
    expect(driftDurationOf(container)).toBe('')
  })

  it('restarts its drift when the photo on screen changes without a new slide', () => {
    const items = somePhotos(8)
    const { container, rerender } = renderWall('filmstrip', items, { index: 2, generation: 7 })
    const before = container.querySelector('[data-motion]')

    // The photo on screen was taken down: the wall falls back to another one and the slide
    // clock gives it a whole interval, with no new generation. A track kept across that went
    // on drifting from where it was, ran out of travel early and stood frozen until the next
    // slide.
    rerender(
      <WallLayouts
        layout="filmstrip"
        items={items}
        slideshow={aSlideshow({ current: items[0] ?? null, index: 0, generation: 7 }, items)}
        kenBurnsDurationMs={KEN_BURNS_MS}
        transitionMs={null}
      />,
    )

    expect(container.querySelector('[data-motion]')).not.toBe(before)
    expect(motionOf(container)).toBe('drift')
  })

  it('restarts its drift when the host changes the interval mid-slide', () => {
    const items = somePhotos(8)
    const { container, rerender } = renderWall('filmstrip', items, { index: 2, generation: 7 })
    const before = container.querySelector('[data-motion]')

    // The slide clock re-arms for a whole new interval; a running animation would only be
    // rescaled against the time it had already spent, and end early.
    rerender(
      <WallLayouts
        layout="filmstrip"
        items={items}
        slideshow={aSlideshow(
          { current: items[2] ?? null, index: 2, generation: 7, intervalMs: INTERVAL_MS * 2 },
          items,
        )}
        kenBurnsDurationMs={KEN_BURNS_MS}
        transitionMs={null}
      />,
    )

    expect(container.querySelector('[data-motion]')).not.toBe(before)
    expect(driftDurationOf(container)).toBe(`${INTERVAL_MS * 2}ms`)
  })

  it('keeps its drift running while the playlist changes under the same slide', () => {
    const items = somePhotos(8)
    const { container, rerender } = renderWall('filmstrip', items, { index: 2, generation: 7 })
    const before = container.querySelector('[data-motion]')

    // A busy cocktail hour publishes every few seconds; the slide clock does not restart on
    // that, so neither may the drift.
    const more = [...items, ...somePhotos(10).slice(8)]
    rerender(
      <WallLayouts
        layout="filmstrip"
        items={more}
        slideshow={aSlideshow({ current: more[2] ?? null, index: 2, generation: 7 }, more)}
        kenBurnsDurationMs={KEN_BURNS_MS}
        transitionMs={null}
      />,
    )

    expect(container.querySelector('[data-motion]')).toBe(before)
  })

  it('anchors a full strip at its start edge, so the drift never uncovers the far edge', () => {
    const { container } = renderWall('filmstrip', somePhotos(8))

    // A centred flex container splits its overflow across both edges, so one frame of
    // drift left the right edge empty — 192px of a 1920 screen, once per slide, all
    // evening. Anchored at the start, the six frames span 0..2304 and the drift ends at
    // -384..1920: every phase in between is fully covered.
    expect(stripOf(container)).toBe('scrolling')
  })

  it('centres a strip the playlist cannot fill, rather than hugging the left edge', () => {
    const { container } = renderWall('filmstrip', somePhotos(4))

    // Nothing overflows here, so there is no overflow to split and centring is right.
    expect(stripOf(container)).toBe('short')
  })

  it('stays anchored under reduced motion, where the strip still overflows', () => {
    asksForNoMotion()

    const { container } = renderWall('filmstrip', somePhotos(8))

    // Whether the strip overflows and whether it is moving are different questions. A
    // full strip that stopped drifting must not also start hanging off both edges.
    expect(motionOf(container)).toBe('still')
    expect(stripOf(container)).toBe('scrolling')
  })
})

/**
 * A grid that composes itself over the evening.
 *
 * It is full from the first frame (UX pass 07/12, H17): every photo the wall holds, up to
 * twelve cells. Which photo sits where comes from the playlist position, so two screens on
 * the same index compose the same grid.
 */
describe('the collage layout', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows every cell it has composed for somebody who asked for no motion', () => {
    asksForNoMotion()

    renderWall('collage', somePhotos(20), { index: 3, generation: 3 })

    // The collage is the third layout that animates beyond the crossfade, and the only
    // one that does not decline its animation in JavaScript: `cell-arrives` ends at the
    // cell's resting state, so `base.css` collapsing it to a single frame lands exactly
    // where the animation would have. What must not depend on motion is the content, and
    // that is what this asserts — the grid is the same grid either way.
    expect(screen.getAllByTestId('wall-slide')).toHaveLength(12)
  })

  it('is full on its first frame, not one photo on a mostly empty screen (H17)', () => {
    renderWall('collage', somePhotos(20))

    expect(screen.getAllByTestId('wall-slide')).toHaveLength(12)
    expect(photoIdsOnScreen()).toEqual(Array.from({ length: 12 }, (_, slot) => `photo-${slot}`))
  })

  it('stops growing at twelve cells however long the evening runs', () => {
    renderWall('collage', somePhotos(200), { index: 400, generation: 400 })

    // The renderer's `COLLAGE_CELLS`, which mirrors `wallLayoutSpec('collage').slotCount`
    // and cannot be joined to it — the import boundary keeps the domain out of `web/`, so
    // the number is pinned twice, here and in `wallLayout.test.ts`. It is also the cap on
    // the elements this layout may hold: an eight-hour run ends with the number of <img>
    // nodes it started with, not with four hundred.
    expect(screen.getAllByTestId('wall-slide')).toHaveLength(12)
  })

  it('never grows past the photos it actually has', () => {
    renderWall('collage', somePhotos(3), { index: 2, generation: 9 })

    // A host switching to the collage an hour in must not be shown nine cells of which
    // six repeat the same three faces.
    expect(screen.getAllByTestId('wall-slide')).toHaveLength(3)
  })

  it('shares the whole screen between the photos it holds: six are two rows of three, not a strip at the top (front audit #9)', () => {
    const { container } = renderWall('collage', somePhotos(6), { index: 5, generation: 5 })

    const stage = stageOf(container)
    expect(stage.style.getPropertyValue('--collage-columns')).toBe('3')
    expect(stage.style.getPropertyValue('--collage-rows')).toBe('2')
    expect(screen.getAllByTestId('wall-slide')).toHaveLength(6)
  })

  it('recycles a cell in turn once the grid is full', () => {
    renderWall('collage', somePhotos(20), { index: 12, generation: 12 })

    // Cell 0's turn comes round after twelve slides. Derived from the position alone, so
    // two projectors hold the same photo in the same cell.
    expect(photoIdsOnScreen()[0]).toBe('photo-12')
    expect(photoIdsOnScreen()[1]).toBe('photo-1')
  })
})

/**
 * Two photos side by side, an older upload beside a newer one.
 *
 * For an ultra-wide screen, where one letterboxed photo leaves two enormous black bars.
 * Neither half crops, and only one half changes at a time — a wall where both cut at
 * once is two slideshows rather than a pairing.
 */
describe('the split layout', () => {
  it('pairs a photo from earlier in the evening with one from the top of the playlist', () => {
    renderWall('split', somePhotos(8), { index: 2 })

    // Newest first, so half a playlist back is an older upload. That pairing is the whole
    // reason a host picks this layout over two mosaic tiles.
    expect(photoIdsOnScreen()).toEqual(['photo-6', 'photo-1'])
  })

  it('changes one pane per interval, so one half is always stable', () => {
    renderWall('split', somePhotos(8), { index: 3 })

    // The right half moved on; the left is exactly where the previous slide left it.
    expect(photoIdsOnScreen()).toEqual(['photo-6', 'photo-3'])
  })

  it('shows the two most recent photos when the playlist is too short to have an old end', () => {
    renderWall('split', somePhotos(3))

    // A lag of one on a three-photo playlist would put the same face in both halves, and
    // that is what the room reads as a fault.
    expect(photoIdsOnScreen()).toEqual(['photo-0', 'photo-1'])
  })

  it('fills one pane rather than repeating the only photo there is', () => {
    renderWall('split', somePhotos(1))

    expect(photoIdsOnScreen()).toEqual(['photo-0'])
  })

  it('captions both panes, because a half screen is big enough to read one', () => {
    renderWall('split', somePhotos(8), { index: 2 })

    expect(screen.getByText('Photo 6')).toBeVisible()
    expect(screen.getByText('Photo 1')).toBeVisible()
    expect(screen.getAllByText('Léa')).toHaveLength(2)
  })

  it('keeps each caption in its own pane, in flow, instead of loose over the wall', () => {
    renderWall('split', somePhotos(8), { index: 2 })

    // `.caption` is absolutely positioned for the spotlight and the mosaic tile, and a
    // <figure> with no `position` of its own is not a containing block. Both split
    // captions therefore resolved against the stage and rendered as one full-width box
    // at the bottom of the screen — printed over each other, and past the overscan inset
    // a consumer projector eats — while the row the pane reserves for them stayed empty.
    // The two previous assertions passed throughout, because jsdom lays nothing out.
    for (const pane of screen.getAllByTestId('wall-slide')) {
      const caption = pane.querySelector('figcaption')
      if (caption === null) throw new Error('a pane rendered no caption')
      expect(getComputedStyle(caption).position).toBe('static')
    }
  })

  it('prepares the photo the next pane will turn to', () => {
    const items = somePhotos(8)

    const { container } = render(
      <WallLayouts
        layout="split"
        items={items}
        slideshow={aSlideshow(
          { current: items[2] ?? null, next: items[3] ?? null, index: 2 },
          items,
        )}
        kenBurnsDurationMs={KEN_BURNS_MS}
        transitionMs={null}
      />,
    )

    // A crossfade that starts before the incoming bytes have arrived shows a blank frame,
    // and on venue Wi-Fi that is most of them. Half a screen makes that very visible.
    expect(container.querySelector('img[aria-hidden="true"]')).toHaveAttribute(
      'src',
      items[3]?.displayUrl ?? '',
    )
  })
})

/**
 * A clip on the wall.
 *
 * The decision under test is not "does a `<video>` render". It is that **one** table
 * decides where a clip plays — `WallLayoutSpec.playsVideo` in the domain, mirrored in
 * `wallLayoutPlayback.ts` and guarded by `wallLayoutContract.test.ts` — and that the four
 * layouts it excludes cost the wall nothing, because a clip's `displayUrl` is already its
 * poster frame.
 */
describe('a clip on the wall', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  /** jsdom has no media pipeline: `play()` is not implemented on the prototype at all. */
  const stubPlayback = (outcome: Promise<void> = Promise.resolve()) =>
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => outcome)

  const oneClip = (): readonly WallItemDto[] => [aWallClip({ caption: 'La première danse' })]

  const playerOnScreen = (container: HTMLElement): HTMLVideoElement | null =>
    container.querySelector('video')

  it.each(['spotlight', 'split'] as const)('plays it in %s', (layout) => {
    stubPlayback()
    const { container } = renderWall(layout, oneClip())

    const player = playerOnScreen(container)
    expect(player).not.toBeNull()
    expect(player).toHaveAttribute('src', '/api/events/camille-et-sacha/photos/clip-1/video')
  })

  it.each(['mosaic', 'polaroid', 'filmstrip', 'collage', 'clothesline'] as const)(
    'shows its poster frame in %s, and mounts no decoder',
    (layout) => {
      stubPlayback()
      const { container } = renderWall(layout, oneClip())

      // Twelve simultaneous decodes is not a slower wall, it is a stuttering one, for
      // eight hours, on a box that is also driving the projector.
      expect(playerOnScreen(container)).toBeNull()
      // And it costs the layout nothing: `displayUrl` is the poster already, so this is
      // the same `<img>` a photograph gets.
      expect(container.querySelector('img')).toHaveAttribute(
        'src',
        '/api/events/camille-et-sacha/photos/clip-1/poster',
      )
    },
  )

  it('starts it muted, because autoplay does not survive sound', () => {
    stubPlayback()
    const { container } = renderWall('spotlight', oneClip())

    const player = playerOnScreen(container)
    // Two reasons at once: a wall that asks for sound in a room with a DJ is a wall
    // nobody hears, and an unmuted video is one no browser starts by itself.
    expect(player?.muted).toBe(true)
    expect(player).toHaveAttribute('autoplay')
    expect(player).toHaveAttribute('playsinline')
    // For the slide's duration: a few seconds of video in an eight-second slot runs round
    // rather than freezing on its last frame.
    expect(player).toHaveAttribute('loop')
  })

  it('names it as a video rather than as a photo', () => {
    stubPlayback()
    const { container } = renderWall('spotlight', oneClip())

    expect(playerOnScreen(container)).toHaveAttribute(
      'aria-label',
      `La première danse — ${fr.wall.videoBy('Léa')}`,
    )
  })

  it('falls back to the poster when the clip will not decode', async () => {
    stubPlayback()
    const { container } = renderWall('spotlight', oneClip())
    const player = playerOnScreen(container)

    fireEvent.error(player as HTMLVideoElement)

    // The wall runs unattended for eight hours. A codec this box does not have must be a
    // still frame, never a black rectangle in the middle of a wedding.
    await waitFor(() => expect(playerOnScreen(container)).toBeNull())
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      '/api/events/camille-et-sacha/photos/clip-1/poster',
    )
  })

  it('falls back to the poster when the browser refuses to autoplay it', async () => {
    // Tested rather than trusted: "muted autoplay is allowed" is a user-agent policy, not
    // a property of this codebase, and a slot sitting black behind a play button is the
    // one outcome nobody in the room can fix.
    stubPlayback(Promise.reject(new DOMException('blocked', 'NotAllowedError')))
    const { container } = renderWall('spotlight', oneClip())

    await waitFor(() => expect(playerOnScreen(container)).toBeNull())
    expect(container.querySelector('img')).not.toBeNull()
  })

  it('leaves a photograph exactly as it was', () => {
    stubPlayback()
    const { container } = renderWall('spotlight', somePhotos(1))

    // The four grid layouts and every photograph must render the same DOM they did
    // before video existed — the wall's visual baselines are pinned against it.
    expect(playerOnScreen(container)).toBeNull()
    expect(container.querySelector('img')).toHaveAttribute('decoding', 'async')
  })
})

/**
 * The spotlight's two recycled layers, when what they hold is a clip.
 *
 * `SlideLayer` keeps both `<figure>` elements for the whole evening, and the one behind
 * holds the item that just left for a full slide after the crossfade. That is the layer
 * this suite is about: what it does with a clip is the difference between one decoder and
 * two, on the layout whose budget is one.
 */
describe('a clip leaving the spotlight', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const media = () => ({
    play: vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(),
    pause: vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {}),
  })

  it('stops the outgoing clip instead of leaving a second decoder running', () => {
    const stub = media()
    const leaving = aWallClip({ id: 'clip-out' })
    const arriving = aWallClip({ id: 'clip-in' })

    renderWall('spotlight', [arriving, leaving], {
      current: arriving,
      previous: leaving,
      generation: 1,
    })

    // One playing, one held still. A clip left running behind an opacity of zero is
    // eight seconds of decoding a projector spends on a picture nobody can see.
    expect(stub.pause).toHaveBeenCalled()
  })

  it('keeps the outgoing clip’s own frame rather than snapping it back to the poster', () => {
    media()
    const leaving = aWallClip({ id: 'clip-out' })
    const arriving = aWallClip({ id: 'clip-in' })

    const { container } = renderWall('spotlight', [arriving, leaving], {
      current: arriving,
      previous: leaving,
      generation: 1,
    })

    // Both layers keep a `<video>`: swapping the outgoing one for its poster would jump
    // the picture back to the first frame at the instant the dissolve starts, which is
    // plainly visible on a three-metre screen.
    expect(container.querySelectorAll('video')).toHaveLength(2)
  })
})

/**
 * A photo that has just been published jumps the queue, so slides stop following each other
 * in list order. What a multi-slot layout does with that is one rule: the slot whose turn it
 * is takes the photo the wall has just moved to, wherever it sits in the playlist.
 */
describe('a photo that jumps the queue', () => {
  const items = somePhotos(10)
  const fresh = aWallItem({ id: 'photo-new', caption: 'Nouvelle', authorName: 'Julie' })
  const withFresh = [fresh, ...items]

  /** Slides 0 to 3 played in list order, then the fresh photo takes slide 4. */
  const afterAFreshOne = {
    index: 0,
    generation: 4,
    current: fresh,
    recent: [
      { item: fresh, fresh: true },
      { item: items[3] ?? null, fresh: false },
      { item: items[2] ?? null, fresh: false },
      { item: items[1] ?? null, fresh: false },
      { item: items[0] ?? null, fresh: false },
    ],
    upcoming: [items[4], items[5], items[6]].filter((item) => item !== undefined),
  } satisfies Partial<Slideshow>

  it('goes into the mosaic tile whose turn it is, and moves no other tile', () => {
    renderWall('mosaic', withFresh, afterAFreshOne)

    // Slide 4 of six tiles is tile 4. Tiles 0-3 hold slides 0-3, tile 5 is not yet at its first turn and still holds the sixth photo of the list.
    expect(photoIdsOnScreen()).toEqual([
      'photo-0',
      'photo-1',
      'photo-2',
      'photo-3',
      'photo-new',
      'photo-4',
    ])
  })

  it('goes into the next collage cell in turn', () => {
    renderWall('collage', withFresh, afterAFreshOne)

    expect(photoIdsOnScreen().slice(0, 5)).toEqual([
      'photo-0',
      'photo-1',
      'photo-2',
      'photo-3',
      'photo-new',
    ])
  })

  it('goes into the next polaroid print in turn', () => {
    renderWall('polaroid', withFresh, {
      ...afterAFreshOne,
      generation: 3,
      recent: [
        { item: fresh, fresh: true },
        { item: items[1] ?? null, fresh: false },
        { item: items[0] ?? null, fresh: false },
      ],
    })

    expect(photoIdsOnScreen()).toContain('photo-new')
  })

  it('shows it on the right pane of the split whatever the turn, not a photo from the other end', () => {
    renderWall('split', withFresh, { ...afterAFreshOne, generation: 4 })

    // Slide 4 is the left pane's turn, which usually looks half a playlist back. A photo
    // that has just been published is shown as it is.
    expect(photoIdsOnScreen()).toContain('photo-new')
  })

  it('still looks back on the left pane for a photo of the rotation', () => {
    renderWall('split', items, {
      index: 4,
      generation: 4,
      current: items[4] ?? null,
      recent: [
        { item: items[4] ?? null, fresh: false },
        { item: items[3] ?? null, fresh: false },
      ],
    })

    expect(photoIdsOnScreen()[0]).toBe('photo-9')
  })

  it('never shows the same photo in both panes of the split, a fresh one keeping its pane', () => {
    // Slide 4 is the left pane's turn and the lag of a ten-photo playlist is five, so the
    // left pane's look back (photo 0 + 5) lands on the photo the right pane took when it
    // was published (photo 5): the same print in both halves.
    renderWall('split', items, {
      index: 0,
      generation: 4,
      current: items[0] ?? null,
      recent: [
        { item: items[0] ?? null, fresh: false },
        { item: items[5] ?? null, fresh: true },
        { item: items[3] ?? null, fresh: false },
      ],
    })

    // The published photo stays where the room is looking; the look back moves on to the
    // next photo of the playlist.
    expect(photoIdsOnScreen()).toEqual(['photo-6', 'photo-5'])
  })

  it('draws the filmstrip from the photo on screen and the slides planned after it', () => {
    renderWall('filmstrip', withFresh, {
      ...afterAFreshOne,
      upcoming: [items[4], items[5], items[6], items[7], items[8]].filter(
        (item) => item !== undefined,
      ),
    })

    expect(photoIdsOnScreen()).toEqual([
      'photo-new',
      'photo-4',
      'photo-5',
      'photo-6',
      'photo-7',
      'photo-8',
    ])
  })

  it('replaces a slot whose photo was taken down by one that is not already up', () => {
    renderWall('mosaic', withFresh, {
      ...afterAFreshOne,
      recent: [
        { item: null, fresh: true },
        { item: items[3] ?? null, fresh: false },
        { item: items[2] ?? null, fresh: false },
        { item: items[1] ?? null, fresh: false },
        { item: items[0] ?? null, fresh: false },
      ],
    })

    const shown = photoIdsOnScreen()
    expect(shown).toHaveLength(6)
    expect(new Set(shown).size).toBe(6)
    expect(shown).toContain('photo-new')
  })

  it('never hangs one photo twice when a short playlist comes round to it', () => {
    const three = somePhotos(3)
    renderWall('mosaic', three, {
      index: 0,
      generation: 5,
      current: three[0] ?? null,
      recent: [
        { item: three[0] ?? null, fresh: false },
        { item: three[1] ?? null, fresh: false },
        { item: three[0] ?? null, fresh: true },
      ],
    })

    const shown = photoIdsOnScreen()
    expect(new Set(shown).size).toBe(shown.length)
  })
})

describe('the first photo of a guest', () => {
  const first = aWallItem({
    id: 'photo-first',
    caption: 'Les confettis',
    authorName: 'Julie',
    firstFromGuest: true,
  })

  const renderSpotlight = (fresh: boolean) =>
    render(
      <WallLayouts
        layout="spotlight"
        items={[first]}
        slideshow={aSlideshow({ current: first, fresh }, [first])}
        kenBurnsDurationMs={KEN_BURNS_MS}
        transitionMs={null}
      />,
    )

  it('says so the first time it comes up on the wall', () => {
    renderSpotlight(true)

    expect(screen.getByText(fr.wall.firstPhotoOf('Julie'))).toBeInTheDocument()
  })

  it('does not say it again when the rotation brings it round', () => {
    renderSpotlight(false)

    expect(screen.queryByText(fr.wall.firstPhotoOf('Julie'))).not.toBeInTheDocument()
  })
})

describe('the first photo of a guest, in a layout that holds several photos', () => {
  const first = aWallItem({
    id: 'photo-first',
    caption: 'Les confettis',
    authorName: 'Julie',
    firstFromGuest: true,
  })
  // Another guest's first photo, up on the wall at the same time but not the one that just
  // came in: the line is for the photo the slide clock has just brought, and for no other.
  const alsoFirst = aWallItem({
    id: 'photo-also-first',
    caption: 'Le gâteau',
    authorName: 'Tom',
    firstFromGuest: true,
  })
  const others = somePhotos(4)
  const items = [first, alsoFirst, ...others]

  const renderCrowd = (layout: WallLayout, fresh: boolean) =>
    renderWall(layout, items, {
      index: 0,
      current: first,
      fresh,
      recent: [
        { item: first, fresh },
        ...items.slice(1, 6).map((item) => ({ item, fresh: false })),
      ],
    })

  const lines = (): readonly HTMLElement[] =>
    screen
      .queryAllByText(fr.wall.firstPhotoOf('Julie'))
      .concat(screen.queryAllByText(fr.wall.firstPhotoOf('Tom')))

  it.each<WallLayout>(['polaroid', 'clothesline', 'split'])(
    'says it under the photo that has just come up in %s, and under no other',
    (layout) => {
      renderCrowd(layout, true)

      const shown = lines()
      expect(shown.map((line) => line.textContent)).toEqual([fr.wall.firstPhotoOf('Julie')])
      expect(shown[0]?.closest('figure')?.getAttribute('data-photo-id')).toBe('photo-first')
    },
  )

  it.each<WallLayout>(['polaroid', 'clothesline', 'split'])(
    'does not say it again in %s when the rotation brings the photo round',
    (layout) => {
      renderCrowd(layout, false)

      expect(lines()).toHaveLength(0)
    },
  )
})

describe('mosaicFit', () => {
  it.each([
    [4000, 3000, 'cover'],
    [3000, 3000, 'cover'],
    [3000, 4000, 'contain'],
    [9, 16, 'contain'],
    [4000, 2000, 'contain'],
  ] as const)('a %i x %i photo is shown with %s', (width, height, fit) => {
    expect(mosaicFit({ width, height })).toBe(fit)
  })
})
