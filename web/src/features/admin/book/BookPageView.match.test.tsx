import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { BookPreviewDto } from '../../../lib/api/dto'
import { aBookPreview, aPreviewPage, aPreviewPhoto } from '../../../testing/renderWithProviders'
import { BookPageView } from './BookPageView'
import type { Sheet } from './bookSpreads'

/** Spec 53, P3: the preview draws what the PDF prints. */

type Look = BookPreviewDto['look']

const look = (over: Partial<Look>): Look => ({ ...aBookPreview().look, ...over })

const first = (preview: BookPreviewDto): Sheet => ({
  kind: 'page',
  page: preview.pages[0]!,
  index: 0,
  half: null,
  number: 1,
})

const draw = (preview: BookPreviewDto, sheet: Sheet = first(preview)) =>
  render(<BookPageView preview={preview} sheet={sheet} quality="display" />)

const slot = (over: object = {}) => ({
  x: 10,
  y: 20,
  w: 40,
  h: 50,
  contain: false,
  hero: true,
  caption: { room: 0, box: null, credit: null },
  ...over,
})

const MISSION = 'Mission : le bal'

describe('the preview, as the PDF', () => {
  it('writes the Magazine cover title in white over the photograph', () => {
    const preview = aBookPreview({ style: 'magazine', look: look({ cover: 'photoFull' }) })
    draw(preview, { kind: 'cover' })

    expect(screen.getByText('Mariage').className).toMatch(/onPhoto/)
  })

  it('writes the mission of a Magazine grid photograph without a caption under it', () => {
    const preview = aBookPreview({
      style: 'magazine',
      pages: [
        aPreviewPage(
          'grid4',
          [aPreviewPhoto('p1', { caption: null, missionLabel: MISSION })],
          [],
          [
            {
              ...slot(),
              under: {
                photo: { x: 10, y: 10, w: 40, h: 36 },
                caption: { text: MISSION, box: { x: 8, y: 47, w: 41, h: 2 }, size: 11 },
                credit: null,
              },
            },
          ],
        ),
      ],
    })
    draw(preview)

    expect(screen.getByText(MISSION).className).toMatch(/under/)
  })

  it('writes the mission of a Souvenir print in its white band, not over the photograph', () => {
    const preview = aBookPreview({
      style: 'souvenir',
      look: look({ polaroid: true, mount: 'polaroid' }),
      pages: [
        aPreviewPage(
          'twoSide',
          [aPreviewPhoto('p1', { caption: 'Le bal', missionLabel: MISSION })],
          [],
          [slot()],
        ),
      ],
    })
    draw(preview)
    const mission = screen.getByText(MISSION)

    expect(mission.className).toMatch(/polaroidMission/)
    expect(mission.className).not.toMatch(/sticker/)
    // Under the caption: its foot is nearer the frame's foot.
    const top = (el: HTMLElement) => Number(el.style.getPropertyValue('--top'))
    expect(top(mission)).toBeLessThan(top(screen.getByText('Le bal')))
  })

  it('shrinks the caption of a Riso double page no further than its PDF strip does', () => {
    const page = aPreviewPage('wide', [aPreviewPhoto('p1', { caption: 'Le bal' })], [], [slot()], {
      span: 2,
    })
    const preview = aBookPreview({
      style: 'riso',
      look: look({ mount: 'duotone' }),
      pages: [page],
    })
    draw(preview, { kind: 'page', page, index: 0, half: 'right', number: 2 })

    expect(screen.getByText('Le bal')).toHaveAttribute('data-fit-min', '7')
  })

  it('prints neither caption, mission nor hearts on the favourites page', () => {
    const preview = aBookPreview({
      style: 'magazine',
      pages: [
        aPreviewPage(
          'favourites',
          [aPreviewPhoto('p1', { caption: 'Le bal', missionLabel: MISSION, hearts: 9 })],
          [],
          [slot()],
          { namesOnly: true },
        ),
      ],
    })
    draw(preview)

    expect(screen.queryByText('Le bal')).toBeNull()
    expect(screen.queryByText(MISSION)).toBeNull()
    expect(screen.queryByText('♥ 9')).toBeNull()
  })

  it('prints no byline under La Gazette’s favourites, which its PDF leaves bare', () => {
    const preview = aBookPreview({
      style: 'gazette',
      look: look({ mount: 'whiteFrame' }),
      pages: [
        aPreviewPage(
          'favourites',
          [aPreviewPhoto('p1', { byline: 'Photo : Léa, 21 h 47' })],
          [],
          [slot()],
          { namesOnly: true },
        ),
      ],
    })
    draw(preview)

    expect(screen.queryByText('Photo : Léa, 21 h 47')).toBeNull()
  })

  it('sets the line of a Planche-contact frame against its number, never centred over it', () => {
    const preview = aBookPreview({
      style: 'planche',
      look: look({ mount: 'frame' }),
      pages: [
        aPreviewPage(
          'twoSide',
          [aPreviewPhoto('p1', { time: '20 h 25', author: 'Léa' })],
          [],
          [slot()],
        ),
      ],
    })
    draw(preview)

    expect(screen.getByText(/20 h 25/).className).toMatch(/middleLeft/)
  })

  it('pins the hearts at the corner of the photograph, not of the page', () => {
    const preview = aBookPreview({
      style: 'magazine',
      look: look({ fullBleed: true }),
      pages: [aPreviewPage('twoSide', [aPreviewPhoto('p1', { hearts: 5 })], [], [slot()])],
    })
    draw(preview)
    const badge = screen.getByText('♥ 5')

    expect(badge.style.getPropertyValue('--x')).toBe('10')
    expect(badge.style.getPropertyValue('--y')).toBe('20')
  })

  it('punches the three strips of the Planche-contact cover and sets its title against the left', () => {
    const preview = aBookPreview({ style: 'planche', look: look({ cover: 'roll' }) })
    const { container } = draw(preview, { kind: 'cover' })

    expect(container.querySelectorAll('[data-perforations]')).toHaveLength(3)
    expect(screen.getByText('Mariage').className).toMatch(/middleLeft/)
  })

  it.each([
    ['roll', /holeInk/],
    ['flatColour', /onAccent/],
  ] as const)('writes the date of a %s back cover in an ink that reads on it', (cover, ink) => {
    const preview = aBookPreview({ look: look({ cover }) })
    draw(preview, { kind: 'back' })

    expect(screen.getByText(preview.cover.subtitle).className).toMatch(ink)
    expect(screen.getByText(preview.texts.createdWith).className).toMatch(ink)
  })

  it('writes the author and the mission of a small photograph on corners on two lines', () => {
    const preview = aBookPreview({
      style: 'noir',
      look: look({ mount: 'corners' }),
      pages: [
        aPreviewPage(
          'twoSide',
          [aPreviewPhoto('p1', { authorLabel: 'photo Léa', missionLabel: MISSION })],
          [],
          [slot()],
        ),
      ],
    })
    draw(preview)

    expect(screen.getByText('photo Léa')).toBeVisible()
    expect(screen.getByText(MISSION)).toBeVisible()
  })

  it('writes the hours and count, without the place, under a section of the Gazette front page', () => {
    const base = aBookPreview()
    const preview = aBookPreview({
      style: 'gazette',
      look: look({ cover: 'masthead' }),
      gazette: {
        name: 'La Soirée',
        issue: 'N° 1',
        edition: 'Édition unique',
        photos: '4 photos',
        guests: '2 invités',
        front: 'À la une',
        standfirst: 'Une soirée.',
        editions: null,
      } as BookPreviewDto['gazette'],
      chapters: [
        {
          ...base.chapters[0]!,
          subtitle: 'de 14 h à 16 h · Mairie · 4 photos',
          gridSubtitle: 'de 14 h à 16 h · 4 photos',
        },
      ],
    })
    draw(preview, { kind: 'cover' })

    expect(screen.getByText('de 14 h à 16 h · 4 photos')).toBeVisible()
    expect(screen.queryByText('de 14 h à 16 h · Mairie · 4 photos')).toBeNull()
  })
})

describe('the gel pen of Album noir in the preview (spec 53, P9)', () => {
  it.each([
    [40, '13', '10'],
    [60, '15', '13'],
  ])('writes a print %s %% wide at the pen size of the PDF', (w, size, floor) => {
    draw(
      aBookPreview({
        style: 'noir',
        look: look({ mount: 'corners' }),
        pages: [
          aPreviewPage(
            'twoSide',
            [aPreviewPhoto('p1', { caption: 'Le bal' })],
            [],
            [slot({ w, caption: { room: 0, box: { x: 10, y: 70, w, h: 6 }, credit: 'pen' } })],
          ),
        ],
      }),
    )
    const caption = screen.getByText('Le bal')

    expect(caption).toHaveAttribute('data-fit-min', floor)
    expect(caption.style.getPropertyValue('--fs')).toBe(size)
  })
})

describe('the first name on a Souvenir print (spec 53, P9)', () => {
  const print = (author: string | null) =>
    aBookPreview({
      style: 'souvenir',
      look: look({ polaroid: true, mount: 'polaroid' }),
      pages: [
        aPreviewPage('twoSide', [aPreviewPhoto('p1', { caption: 'Le bal', author })], [], [slot()]),
      ],
    })

  it('is written in the white margin of the frame', () => {
    draw(print('Karim'))

    expect(screen.getByText('Karim').className).toMatch(/polaroidName/)
  })

  it('takes several lines in the frame when it is too long for the print', () => {
    const author = 'W'.repeat(40)
    const preview = print(author)
    Object.assign(preview.pages[0]!.photos[0]!, {
      nameAdvances: Array.from(author, () => 0.9),
    })
    const { container } = draw(preview)
    const name = container.querySelector<HTMLElement>('[class*="polaroidName"]')!
    const lines = [...name.querySelectorAll('span')].map((line) => line.textContent)

    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join('')).toBe(author)
    expect(name.style.fontSize).toBe('calc(9 * var(--pt))')
    // The white margin holds the caption's band and every line under it.
    const frame = container.querySelector<HTMLElement>('[class*="polaroid"]')!
    const band = Number(frame.style.getPropertyValue('--band'))
    expect(Number(name.style.getPropertyValue('--line'))).toBeCloseTo(lines.length * 9 * 1.3, 6)
    expect(Number(name.style.getPropertyValue('--top'))).toBeCloseTo(0, 6)
    expect(band).toBeGreaterThan(0)
  })

  it('is nowhere when the host hides the names', () => {
    const { container } = draw(print(null))

    expect(container.querySelector('[class*="polaroidName"]')).toBeNull()
  })
})

describe('the chapter openings of Riso and Collection, as the PDF (spec 53)', () => {
  const chapter = { ...aBookPreview().chapters[0]!, index: 0, title: 'Dîner', series: 'Série 1' }
  const opening = (opener: 'flat' | 'series') =>
    draw(
      aBookPreview({
        look: look({ chapterOpener: opener }),
        chapters: [chapter],
        pages: [{ ...aPreviewPage('chapter', []), chapter: 0 }],
      }),
    )

  it('keeps the hollow number of a Riso opening above its title, centred in the PDF box', () => {
    opening('flat')
    const figure = screen.getByText('1')
    const mm = (name: string) => (Number(figure.style.getPropertyValue(name)) / 100) * 210

    expect(mm('--y')).toBeCloseTo(2, 6)
    expect(mm('--h')).toBeCloseTo(122, 6)
    expect(figure.className).toMatch(/middle/)
  })

  it('sets the name of a Collection series against the left, under its number', () => {
    opening('series')

    expect(screen.getByText('DÎNER').className).toMatch(/middleLeft/)
  })
})
