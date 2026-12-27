import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { BookPreviewDto } from '../../../lib/api/dto'
import { aBookPreview, aPreviewPage, aPreviewPhoto } from '../../../testing/renderWithProviders'
import { BookPageView } from './BookPageView'
import { BAND_LEFT_SHARE, GLYPH_EM } from './BookGazette'
import type { Sheet } from './bookSpreads'

const page = (preview: BookPreviewDto, template: string): Sheet => {
  const found = preview.pages.findIndex((p) => p.template === template)
  const planned = preview.pages[found]!
  return { kind: 'page', page: planned, index: found, half: null, number: found + 1 }
}

const plainText = (box: { x: number; y: number; w: number; h: number }, size: number) => ({
  box,
  size,
  lineHeight: size * 1.2,
})

const draw = (preview: BookPreviewDto, sheet: Sheet, quality: 'thumb' | 'display' = 'display') =>
  render(<BookPageView preview={preview} sheet={sheet} quality={quality} />)

describe('BookPageView, the covers', () => {
  it('writes the title and the subtitle on the cover, over the cover photograph', () => {
    const preview = aBookPreview()
    const { container } = draw(preview, { kind: 'cover' })

    expect(screen.getByText('Mariage')).toBeVisible()
    expect(screen.getByText('14 juin 2026')).toBeVisible()
    expect(container.querySelector('img')).toHaveAttribute('src', preview.cover.photo.displayUrl)
  })

  it('uses the miniature of the photograph for the strip, and the large one for the open book', () => {
    const preview = aBookPreview()

    expect(
      draw(preview, { kind: 'cover' }, 'thumb').container.querySelector('img'),
    ).toHaveAttribute('src', preview.cover.photo.thumbUrl)
  })

  it('runs the Magazine cover to the edges with the title over it', () => {
    const preview = aBookPreview({
      style: 'magazine',
      look: {
        fullBleed: true,
        polaroid: false,
        mount: 'none',
        cover: 'photoFull',
        captionStyle: 'plain',
        chapterOpener: 'centered',
        completionPage: false,
        minBodySize: 9,
      },
    })
    const { container } = draw(preview, { kind: 'cover' })

    expect(container.querySelector('img')?.className).toMatch(/bleed/)
    expect(screen.getByText('Mariage')).toBeVisible()
  })

  it('holds a polaroid on the Souvenir cover, tilted and taped', () => {
    const preview = aBookPreview({
      style: 'souvenir',
      look: {
        fullBleed: false,
        polaroid: true,
        mount: 'polaroid',
        cover: 'plain',
        captionStyle: 'plain',
        chapterOpener: 'centered',
        completionPage: false,
        minBodySize: 11,
      },
    })
    const { container } = draw(preview, { kind: 'cover' })

    const frame = container.querySelector<HTMLElement>('[class*="polaroid"]')!
    expect(frame.style.getPropertyValue('--rot')).toMatch(/deg$/)
    expect(container.querySelector('[class*="tape"]')).not.toBeNull()
  })

  it('draws the back cover with the title and the mention, and the inside of a cover blank', () => {
    const preview = aBookPreview()
    draw(preview, { kind: 'back' })
    expect(screen.getByText('Mariage')).toBeVisible()
    expect(screen.getByText(preview.texts.createdWith)).toBeVisible()

    const blank = draw(preview, { kind: 'inside' })
    expect(blank.container.querySelectorAll('img, p')).toHaveLength(0)
  })
})

describe('BookPageView, the pages', () => {
  it('puts the caption and the first name under a lone photograph', () => {
    const preview = aBookPreview()
    draw(preview, page(preview, 'single'))

    expect(screen.getByText('Le gâteau')).toBeVisible()
    expect(screen.getByText('Léa')).toBeVisible()
  })

  it('writes the caption and the name on two lines of the band of a full page', () => {
    const preview = aBookPreview({
      style: 'magazine',
      look: { ...aBookPreview().look, fullBleed: true },
      pages: [
        aPreviewPage(
          'full',
          [aPreviewPhoto('p1', { caption: 'Le bal', author: 'Léa' })],
          [],
          [
            {
              x: 0,
              y: 0,
              w: 100,
              h: 100,
              contain: false,
              hero: true,
              caption: { room: 0, box: null, credit: 'pen' },
            },
          ],
        ),
      ],
    })
    draw(preview, page(preview, 'full'))

    expect(screen.getByText(/Le bal/).textContent).toBe('Le bal\nLéa')
  })

  it('draws no line for a photograph that has none', () => {
    const preview = aBookPreview()
    const { container } = draw(preview, page(preview, 'twoStack'))

    expect(container.querySelectorAll('img')).toHaveLength(2)
    expect(container.querySelectorAll('p')).toHaveLength(0)
  })

  it('writes the caption and the name of a photograph among several under it, where the server laid them', () => {
    const preview = aBookPreview({
      pages: [
        aPreviewPage(
          'twoStack',
          [aPreviewPhoto('p2', { caption: 'Les mariés' }), aPreviewPhoto('p3')],
          [],
          [
            {
              x: 17,
              y: 8,
              w: 66,
              h: 41,
              contain: false,
              hero: false,
              caption: { room: 0, box: null, credit: null },
              under: {
                photo: { x: 20, y: 8, w: 60, h: 37 },
                caption: { text: 'Les mariés', box: { x: 17, y: 46, w: 66, h: 2 }, size: 11 },
                credit: { text: 'Léa, 21:47', box: { x: 17, y: 48, w: 66, h: 2 }, size: 9 },
              },
            },
            {
              x: 17,
              y: 51,
              w: 66,
              h: 41,
              contain: false,
              hero: false,
              caption: { room: 0, box: null, credit: null },
            },
          ],
        ),
      ],
    })
    const { container } = draw(preview, page(preview, 'twoStack'))

    const caption = screen.getByText('Les mariés')
    expect(caption.className).toMatch(/under/)
    expect(caption.style.getPropertyValue('--y')).toBe('46')
    expect(screen.getByText('Léa, 21:47').style.getPropertyValue('--y')).toBe('48')
    // The photograph takes the box the words leave it.
    expect(container.querySelector('img')!.style.getPropertyValue('--h')).toBe('37')
  })

  it('counts the hearts on the hero of a Magazine page only', () => {
    const slots = [
      {
        x: 0,
        y: 0,
        w: 100,
        h: 100,
        contain: false,
        hero: true,
        caption: { room: 0, box: null, credit: null },
      },
    ]
    const hearted = [aPreviewPhoto('p1', { hearts: 5 })]
    const magazine = aBookPreview({
      style: 'magazine',
      look: {
        fullBleed: true,
        polaroid: false,
        mount: 'none',
        cover: 'photoFull',
        captionStyle: 'plain',
        chapterOpener: 'centered',
        completionPage: false,
        minBodySize: 9,
      },
      pages: [aPreviewPage('full', hearted, [], slots)],
    })
    draw(magazine, page(magazine, 'full'))
    expect(screen.getByText('♥ 5')).toBeVisible()
  })

  it('shows no heart badge in Classique', () => {
    const classique = aBookPreview({
      pages: [
        aPreviewPage(
          'single',
          [aPreviewPhoto('p1', { hearts: 5 })],
          [],
          [
            {
              x: 12,
              y: 10,
              w: 76,
              h: 66,
              contain: true,
              hero: true,
              caption: { room: 0, box: null, credit: null },
            },
          ],
        ),
      ],
    })
    draw(classique, page(classique, 'single'))
    expect(screen.queryByText('♥ 5')).toBeNull()
  })

  it('writes the evening in numbers with the labels of the book language', () => {
    const preview = aBookPreview()
    draw(preview, page(preview, 'stats'))

    expect(screen.getByText(preview.texts.statsTitle)).toBeVisible()
    expect(screen.getByText(preview.texts.statHearts)).toBeVisible()
    expect(screen.getByText('3')).toBeVisible()
  })

  it('draws a day page as the server laid it out: its words, and each photograph cropped on its point', () => {
    const preview = aBookPreview({
      pages: [
        {
          ...aPreviewPage('contents', [], []),
          day: {
            texts: [
              {
                text: 'La journée',
                box: { x: 9, y: 9, w: 82, h: 12 },
                role: 'title',
                size: 34,
                floor: 18,
                align: 'left',
                valign: 'top',
                ink: 'ink',
              },
              {
                text: 'page 4',
                box: { x: 9, y: 76, w: 30, h: 4 },
                role: 'authors',
                size: 11,
                floor: 9,
                align: 'right',
                valign: 'middle',
                ink: 'accent',
              },
            ],
            rules: [{ x: 9, y: 58.7, w: 82, ink: 'ink' }],
            tiles: [
              {
                box: { x: 9, y: 50, w: 4, h: 5 },
                photo: {
                  id: 'a',
                  url: '/thumb-a',
                  width: 1600,
                  height: 1200,
                  focal: null,
                  autoFocal: { x: 1, y: 0.5 },
                },
              },
            ],
            photo: null,
          },
        },
      ],
    })
    const { container } = draw(preview, page(preview, 'contents'))

    expect(screen.getByText('La journée')).toHaveAttribute('data-fit-min', '18')
    expect(screen.getByText('page 4')).toHaveStyle({ textAlign: 'end' })
    const tile = container.querySelector('img[src="/thumb-a"]') as HTMLImageElement
    expect(tile.style.getPropertyValue('--x')).toBe('9')
    expect(tile.style.objectPosition).toBe('100% 50%')
  })

  it('opens a chapter with its numeral, its name and its hours', () => {
    const preview = aBookPreview({
      chapters: [
        {
          index: 1,
          numeral: 'II',
          hour: '21',
          title: 'La nuit',
          subtitle: 'de 23 h à 2 h · 40 photos',
          firstPage: 20,
          printed: { title: true, subtitle: true },
          series: 'Série 1',
          stickers: '12 vignettes',
          brief: [],
        },
      ],
      pages: [aPreviewPage('chapter', [], [{ x: 20, y: 34, w: 60, h: 32 }], [], { chapter: 0 })],
    })
    // The page points at chapter 0 of the list: give it that one.
    const sheet = page({ ...preview, chapters: [{ ...preview.chapters[0]!, index: 0 }] }, 'chapter')
    draw({ ...preview, chapters: [{ ...preview.chapters[0]!, index: 0 }] }, sheet)

    expect(screen.getByText('II')).toBeVisible()
    expect(screen.getByText('La nuit')).toBeVisible()
    expect(screen.getByText('de 23 h à 2 h · 40 photos')).toBeVisible()
  })

  it('writes the messages of the guest book with their authors, under the heading on the first page', () => {
    const preview = aBookPreview({
      pages: [
        aPreviewPage(
          'messages',
          [],
          [
            { x: 10, y: 16, w: 38, h: 34 },
            { x: 52, y: 16, w: 38, h: 34 },
          ],
          [],
          {
            firstMessages: true,
            messages: [
              { text: 'Bravo', author: 'Zoé' },
              { text: 'Merci', author: null },
            ],
            guestbookPlain: {
              heading: plainText({ x: 9, y: 8, w: 82, h: 8 }, 32),
              mark: null,
              align: 'left',
              photo: null,
              items: [
                {
                  text: plainText({ x: 9, y: 20, w: 38, h: 6 }, 27),
                  author: plainText({ x: 9, y: 27, w: 38, h: 3 }, 14),
                  note: null,
                },
                { text: plainText({ x: 53, y: 20, w: 38, h: 6 }, 16), author: null, note: null },
              ],
            },
          },
        ),
      ],
    })
    draw(preview, page(preview, 'messages'))

    expect(screen.getByText(preview.texts.guestbook)).toBeVisible()
    expect(screen.getByText('Zoé')).toBeVisible()
    expect(screen.getByText('Merci')).toBeVisible()
  })

  it('sets each plain message at the size, line and place the layout gives it', () => {
    const preview = aBookPreview({
      pages: [
        aPreviewPage('messages', [], [], [], {
          messages: [{ text: 'Santé !', author: 'Hugo' }],
          guestbookPlain: {
            heading: null,
            mark: null,
            align: 'left',
            photo: null,
            items: [
              {
                text: plainText({ x: 9, y: 20, w: 38, h: 6 }, 27),
                author: plainText({ x: 9, y: 27, w: 38, h: 3 }, 14),
                note: {
                  frame: { x: 6, y: 18, w: 44, h: 16 },
                  tape: { x: 22, y: 17, w: 12, h: 2 },
                  tilt: -1,
                },
              },
            ],
          },
        }),
      ],
    })
    draw(preview, page(preview, 'messages'))

    const words = screen.getByText('Santé !')
    expect(words.style.getPropertyValue('--fs')).toBe('27')
    expect(words.style.getPropertyValue('--lh')).toBe('1.2')
    // Placed within its note, which the browser turns around its centre as the PDF does.
    expect(Number(words.style.getPropertyValue('--x'))).toBeCloseTo(((9 - 6) / 44) * 100)
    expect(words.parentElement!.style.getPropertyValue('--tilt')).toBe('-1deg')
    expect(screen.getByText('Hugo')).toBeVisible()
  })

  it('shows the guest photograph the layout places under a message alone on its page', () => {
    const preview = aBookPreview({
      pages: [
        aPreviewPage('messages', [], [], [], {
          messages: [{ text: 'Santé !', author: 'Hugo' }],
          messagePhoto: aBookPreview().cover.photo,
          guestbookPlain: {
            heading: null,
            mark: null,
            align: 'left',
            items: [],
            photo: {
              image: { x: 9, y: 60, w: 38, h: 26 },
              caption: plainText({ x: 50, y: 82, w: 40, h: 4 }, 10),
              captionText: 'Une photo de Hugo, 23 h 31',
              print: null,
            },
          },
        }),
      ],
    })
    const { container } = draw(preview, page(preview, 'messages'))

    expect(screen.getByText('Une photo de Hugo, 23 h 31')).toBeVisible()
    const image = container.querySelector('img')!
    expect(image.getAttribute('src')).toBe(aBookPreview().cover.photo.displayUrl)
    expect(image.style.getPropertyValue('--w')).toBe('38')
  })

  it('keeps the heading of the guest book for its first page', () => {
    const preview = aBookPreview({
      pages: [
        aPreviewPage('messages', [], [{ x: 10, y: 16, w: 38, h: 34 }], [], {
          messages: [{ text: 'Suite', author: null }],
        }),
      ],
    })
    draw(preview, page(preview, 'messages'))

    expect(screen.queryByText(preview.texts.guestbook)).toBeNull()
  })

  it('quotes a message on its own page', () => {
    const preview = aBookPreview({
      pages: [
        aPreviewPage('quote', [], [{ x: 16, y: 38, w: 68, h: 24 }], [], {
          messages: [{ text: 'La plus belle soirée', author: 'Léa' }],
        }),
      ],
    })
    draw(preview, page(preview, 'quote'))

    expect(screen.getByText('La plus belle soirée')).toBeVisible()
    expect(screen.getByText('Léa')).toBeVisible()
  })

  it('thanks the photographers by name, and says what the book leaves out on the closing page', () => {
    const preview = aBookPreview({ closingNotes: ['2 vidéos ne figurent pas dans ce livre'] })
    draw(preview, page(preview, 'thanks'))
    expect(screen.getByText(preview.thanks.heading)).toBeVisible()
    expect(screen.getByText('Léa')).toBeVisible()

    draw(preview, page(preview, 'end'))
    expect(screen.getByText('2 vidéos ne figurent pas dans ce livre')).toBeVisible()
  })

  it('runs a double-page photograph over two faces, each showing its own half', () => {
    const wide = aPreviewPage('wide', [aPreviewPhoto('p1', { caption: 'Le toast' })], [], [], {
      span: 2,
    })
    const preview = aBookPreview({ pages: [wide] })
    const left = draw(preview, { kind: 'page', page: wide, index: 0, half: 'left', number: 1 })
    expect(left.container.querySelector('img')?.className).not.toMatch(/wideRight/)
    expect(screen.queryByText('Le toast')).toBeNull()
    left.unmount()

    const right = draw(preview, { kind: 'page', page: wide, index: 0, half: 'right', number: 2 })
    expect(right.container.querySelector('img')?.className).toMatch(/wideRight/)
    expect(screen.getByText('Le toast')).toBeVisible()
  })

  it('draws Souvenir photographs as tilted polaroids with their caption and mission sticker', () => {
    const preview = aBookPreview({
      style: 'souvenir',
      look: {
        fullBleed: false,
        polaroid: true,
        mount: 'polaroid',
        cover: 'plain',
        captionStyle: 'plain',
        chapterOpener: 'centered',
        completionPage: false,
        minBodySize: 11,
      },
      pages: [
        aPreviewPage(
          'twoSide',
          [aPreviewPhoto('p2', { caption: 'Le bal', missionLabel: 'Mission : le bal' })],
          [],
          [
            {
              x: 8,
              y: 17,
              w: 41,
              h: 66,
              contain: false,
              hero: false,
              caption: { room: 0, box: null, credit: null },
            },
          ],
        ),
      ],
    })
    draw(preview, page(preview, 'twoSide'))

    expect(screen.getByText('Le bal')).toBeVisible()
    expect(screen.getByText('Mission : le bal')).toBeVisible()
  })
})

const NOIR_LOOK = {
  fullBleed: false,
  polaroid: false,
  mount: 'corners',
  cover: 'cloth',
  captionStyle: 'gel',
  chapterOpener: 'glassine',
  completionPage: false,
  minBodySize: 11,
} as const

describe('BookPageView, Album noir', () => {
  it('sets the stats figures in lining numerals, so a 1 is not read as an I', () => {
    const css = readFileSync('web/src/features/admin/book/BookPageView.module.css', 'utf8')
    expect(css).toMatch(/\.stat \{[^}]*font-variant-numeric:\s*lining-nums/)
  })

  it('puts the cover photograph on four corners over the cloth, the title in gilt', () => {
    const preview = aBookPreview({ style: 'noir', look: NOIR_LOOK })
    const { container } = draw(preview, { kind: 'cover' })

    expect(container.querySelector('[class*="cloth"]')).not.toBeNull()
    expect(container.querySelectorAll('[class*="corner-"]')).toHaveLength(4)
    expect(screen.getByText('Mariage').className).toMatch(/gilt/)
    expect(
      container.querySelector<HTMLElement>('[data-mount]')!.style.getPropertyValue('--rot'),
    ).toMatch(/deg$/)
  })

  it('tilts a mounted photograph by one degree at most', () => {
    const preview = aBookPreview({ style: 'noir', look: NOIR_LOOK })
    const { container } = draw(preview, { kind: 'cover' })

    const angle = parseFloat(
      container.querySelector<HTMLElement>('[data-mount]')!.style.getPropertyValue('--rot'),
    )
    expect(Math.abs(angle)).toBeLessThanOrEqual(1)
  })

  it('draws the back cover on the cloth with the title in gilt', () => {
    const preview = aBookPreview({ style: 'noir', look: NOIR_LOOK })
    const { container } = draw(preview, { kind: 'back' })

    expect(container.querySelector('[class*="cloth"]')).not.toBeNull()
    expect(screen.getByText('Mariage').className).toMatch(/gilt/)
  })

  it('holds each photograph on corners with its caption in gel pen and its credit line', () => {
    const preview = aBookPreview({
      style: 'noir',
      look: NOIR_LOOK,
      pages: [
        aPreviewPage(
          'twoSide',
          [aPreviewPhoto('p2', { caption: 'Le bal', authorLabel: 'photo Léa' })],
          [],
          [
            {
              x: 8,
              y: 17,
              w: 41,
              h: 66,
              contain: false,
              hero: false,
              caption: { room: 31, box: { x: 0, y: 360, w: 244, h: 25 }, credit: 'pen' },
            },
          ],
        ),
      ],
    })
    const { container } = draw(preview, page(preview, 'twoSide'))

    expect(container.querySelectorAll('[data-mount]')).toHaveLength(1)
    expect(screen.getByText('Le bal').className).toMatch(/caption/)
    expect(screen.getByText('photo Léa')).toBeVisible()
  })

  it('opens a chapter on tracing paper with its numeral', () => {
    const preview = aBookPreview({
      style: 'noir',
      look: NOIR_LOOK,
      chapters: [
        {
          index: 0,
          numeral: 'I',
          hour: '21',
          title: 'La soirée',
          subtitle: 'de 19 h à 22 h · 4 photos',
          firstPage: 3,
          printed: { title: true, subtitle: true },
          series: 'Série 1',
          stickers: '12 vignettes',
          brief: [],
        },
      ],
      pages: [{ ...aPreviewPage('chapter', [], [{ x: 20, y: 34, w: 60, h: 32 }]), chapter: 0 }],
    })
    const { container } = draw(preview, page(preview, 'chapter'))

    expect(container.querySelector('[class*="glass"]')).not.toBeNull()
    expect(screen.getByText('I')).toBeVisible()
    expect(screen.getByText('La soirée')).toBeVisible()
  })
})

describe('BookPageView, Planche-contact and Collection (spec 46)', () => {
  const photo = (id: string, n: number) =>
    aPreviewPhoto(id, { photoNumber: n, selectionNumber: n, time: '21:47', author: 'Léa' })
  const filmLook = {
    ...aBookPreview().look,
    mount: 'frame' as const,
    cover: 'roll' as const,
    captionStyle: 'frameNo' as const,
    chapterOpener: 'contact' as const,
  }
  const stickerLook = {
    ...aBookPreview().look,
    mount: 'sticker' as const,
    cover: 'flatColour' as const,
    captionStyle: 'stickerNo' as const,
    chapterOpener: 'series' as const,
    completionPage: true,
  }

  it('puts the date of the Collection cover wholly inside its navy band, and the author and hour on the sticker', () => {
    const preview = aBookPreview({
      style: 'collection',
      look: stickerLook,
      cover: { ...aBookPreview().cover, photo: photo('c1', 1) },
    })
    const { container } = draw(preview, { kind: 'cover' })
    const num = (el: Element, name: string): number =>
      Number.parseFloat((el as HTMLElement).style.getPropertyValue(name))
    const band = container.querySelector('[data-band]')!
    const subtitle = container.querySelector('[data-subtitle]')!
    expect(num(subtitle, '--y')).toBeGreaterThanOrEqual(num(band, '--y'))
    expect(num(subtitle, '--y') + num(subtitle, '--h')).toBeLessThanOrEqual(
      num(band, '--y') + num(band, '--h') + 1e-9,
    )
    // The band is the PDF's: the last 24 mm of 210.
    expect(num(band, '--y')).toBeCloseTo((186 / 210) * 100, 3)
    expect(screen.getByText(/Léa/)).toHaveTextContent('21:47')
  })

  it('draws the progress bar light with a navy fill, and the tally beside it, not over it', () => {
    const preview = aBookPreview({
      style: 'collection',
      look: stickerLook,
      completion: { kept: 3, total: 8, holes: true },
    })
    const { container } = draw(preview, {
      kind: 'page',
      page: aPreviewPage('thanks', [], [], []),
      index: 0,
      half: null,
      number: 1,
    })
    const num = (el: Element, name: string): number =>
      Number.parseFloat((el as HTMLElement).style.getPropertyValue(name))
    const track = container.querySelector('[data-track]')!
    const tally = container.querySelector('[data-tally]')!
    expect(tally).toHaveTextContent('3 / 8')
    expect(num(tally, '--x')).toBeGreaterThanOrEqual(num(track, '--x') + num(track, '--w'))
  })

  it('draws the contact sheet: a strip per row of six, a number under each view, a circle on a circled one', () => {
    const photos = Array.from({ length: 8 }, (_, i) => photo(`p${i}`, i + 1))
    const slots = photos.map((_, i) => ({
      x: 9 + (i % 6) * 13,
      y: 17 + Math.floor(i / 6) * 13,
      w: 12,
      h: 8,
      contain: true,
      hero: false,
      caption: { room: 0, box: null, credit: null },
    }))
    const boxes = [0, 1, 2, 3].map((i) => ({ x: 9, y: 4 + i, w: 40, h: 3 }))
    const page = aPreviewPage('contactSheet', photos, boxes, slots, {
      circled: ['p1'],
      sheet: { plate: 'Planche 1', views: '8 vues', hours: '21:00 à 23:00' },
    })
    const { container } = render(
      <BookPageView
        preview={aBookPreview({ style: 'planche', look: filmLook, pages: [page] })}
        sheet={{ kind: 'page', page, index: 0, half: null, number: 1 }}
        quality="thumb"
      />,
    )
    expect(container.querySelectorAll('[data-strip]')).toHaveLength(2)
    expect(screen.getByText('Planche 1')).toBeInTheDocument()
    expect(screen.getByText('8')).toBeInTheDocument()
  })

  it('draws a sticker page with its real numbers and an empty case', () => {
    const photos = [photo('a', 3), photo('b', 5)]
    const slots = photos.map((_, i) => ({
      x: 8 + i * 30,
      y: 16,
      w: 25,
      h: 34,
      contain: true,
      hero: false,
      caption: { room: 0, box: null, credit: null },
    }))
    const page = aPreviewPage('sticker6', photos, [{ x: 8, y: 6, w: 84, h: 7 }], slots, {
      empties: [{ x: 8, y: 56, w: 25, h: 34, number: 4 }],
      stickerRange: 'Numéros 003 à 005',
    })
    const { container } = render(
      <BookPageView
        preview={aBookPreview({ style: 'collection', look: stickerLook, pages: [page] })}
        sheet={{ kind: 'page', page, index: 0, half: null, number: 1 }}
        quality="thumb"
      />,
    )
    expect(container.querySelectorAll('[data-sticker]')).toHaveLength(2)
    expect(container.querySelectorAll('[data-empty-case]')).toHaveLength(1)
    expect(screen.getByText('003')).toBeInTheDocument()
    expect(screen.getByText('005')).toBeInTheDocument()
    expect(screen.getByText('004')).toBeInTheDocument()
    expect(screen.getByText('Numéros 003 à 005')).toBeInTheDocument()
  })
})

describe('BookPageView, La Gazette (spec 46, B4)', () => {
  const GAZETTE = {
    name: 'La Soirée',
    issue: 'N° 1',
    edition: 'Édition du 14 juin',
    photos: '42 photos',
    guests: '9 invités',
    editions: null,
    front: 'À la une',
    standfirst: '42 photos, 9 photographes, 18 cœurs envoyés, 6 mots dans le livre d’or',
    inIssue: 'Dans ce numéro',
    letters: 'Courrier des lecteurs',
    lettersCount: '6 mots dans le livre d’or',
    classifieds: 'Petites annonces',
    ads: ['Annonce un', 'Annonce deux', 'Annonce trois'],
    ours: 'L’ours',
    made: 'Fabrication : EventSlide',
    circulation: 'Diffusion : un exemplaire',
    signoff: 'À la prochaine !',
  }
  const gazetteLook = {
    ...aBookPreview().look,
    mount: 'whiteFrame' as const,
    cover: 'masthead' as const,
    captionStyle: 'byline' as const,
    chapterOpener: 'bandeau' as const,
  }
  const chapter = {
    index: 0,
    numeral: 'I',
    hour: '21',
    title: 'La soirée',
    subtitle: 'de 19 h à 22 h · 4 photos',
    firstPage: 3,
    printed: { title: true, subtitle: true },
    series: 'Série 1',
    stickers: '12 vignettes',
    brief: ['Arrivée : 19 h 02.', 'Le plus aimé : 4 cœurs.'],
  }
  const lead = {
    headline: { x: 12.6, y: 27, w: 184.8, h: 16.5 },
    dek: { x: 12.6, y: 44, w: 184.8, h: 5.5 },
    frame: 1.6,
    captionSize: 9.5,
    photo: { x: 14.2, y: 53.6, w: 181.6, h: 107 },
    area: { x: 12.6, y: 52, w: 184.8, h: 145 },
    byline: { x: 12.6, y: 163, w: 184.8, h: 5 },
    caption: { x: 12.6, y: 169, w: 184.8, h: 10.6 },
    columns: { x: 12.6, y: 173, w: 184.8, h: 24, count: 3 as const, size: 10, signatureSize: 8.5 },
    words: [{ text: 'Vive les mariés !', author: 'Karim', column: 0 }],
  }

  it('sets the front page as a masthead: the nameplate, two ears, the standfirst, the cover photograph in a frame', () => {
    const preview = aBookPreview({
      style: 'gazette',
      look: gazetteLook,
      gazette: GAZETTE,
      chapters: [chapter],
    })
    const { container } = draw(preview, { kind: 'cover' })

    expect(screen.getByText('La Soirée')).toBeVisible()
    expect(container.querySelectorAll('[data-ornament="ear"]')).toHaveLength(2)
    expect(screen.getByText(GAZETTE.standfirst)).toBeVisible()
    expect(container.querySelectorAll('[data-ornament="frame"] img')).toHaveLength(1)
    expect(screen.getByText('Photo : Léa, 21:47')).toBeVisible()
  })

  it('opens a section as a front page: band, facts, framed lead photograph and columns of words', () => {
    const photo = aPreviewPhoto('p1', { caption: 'Le gâteau' })
    const planned = aPreviewPage(
      'chapter',
      [photo],
      [],
      [
        {
          x: 7,
          y: 30,
          w: 86,
          h: 38,
          contain: true,
          hero: true,
          caption: { room: 50, box: { x: 0, y: 0, w: 0, h: 30 }, credit: 'below' },
        },
      ],
      {
        chapter: 0,
        lead,
      },
    )
    const preview = aBookPreview({
      style: 'gazette',
      look: gazetteLook,
      gazette: GAZETTE,
      chapters: [chapter],
      pages: [planned],
    })
    const { container } = draw(preview, {
      kind: 'page',
      page: planned,
      index: 0,
      half: null,
      number: 1,
    })

    expect(container.querySelectorAll('[data-band]')).toHaveLength(1)
    expect(screen.getByText('La Soirée · I')).toBeVisible()
    expect(container.querySelectorAll('[data-ornament="frame"] img')).toHaveLength(1)
    expect(screen.getByText(chapter.brief.join(' '))).toBeVisible()
    expect(screen.getByText('Le gâteau')).toBeVisible()
    expect(screen.getByText('Vive les mariés !')).toBeVisible()
    expect(screen.getByText('— Karim')).toBeVisible()
    // The sizes are the server's (it measured the words in the book's faces), never estimated here.
    const size = (el: Element | null, name: string) =>
      (el as HTMLElement).style.getPropertyValue(name)
    expect(size(screen.getByText('Le gâteau'), '--fs')).toBe(String(lead.captionSize))
    const columns = container.querySelector('[data-lead-columns]')
    expect(size(columns, '--fs')).toBe('10')
    expect(size(columns, '--signature-fs')).toBe('8.5')
  })

  it('sizes the note of a section band to fit its half of the band, for the longest dateline of any language', () => {
    // The browser cannot shrink a text to fit as the PDF does: the size is an estimate, and an estimate that is
    // too narrow cut "1 photo" off a band in a browser that fell back on a wider face (the e2e of 18/12).
    const datelines = [
      'from 10:14 AM to 10:14 PM · 100 photos',
      'von 22:14 bis 23:59 Uhr · 100 Fotos',
      'de 22 h 14 à 23 h 59 · 100 photos',
      'das 22h14 às 23h59 · 100 fotos',
      'dalle 22:14 alle 23:59 · 100 foto',
      'van 22:14 tot 23:59 · 100 foto’s',
      'de 22:14 a 23:59 · 100 fotos',
    ]
    const num = (el: Element, name: string): number =>
      Number.parseFloat((el as HTMLElement).style.getPropertyValue(name))
    for (const subtitle of datelines) {
      const planned = aPreviewPage(
        'chapter',
        [aPreviewPhoto('p1')],
        [],
        [
          {
            x: 7,
            y: 30,
            w: 86,
            h: 38,
            contain: true,
            hero: true,
            caption: { room: 0, box: null, credit: null },
          },
        ],
        { chapter: 0, lead },
      )
      const { container, unmount } = draw(
        aBookPreview({
          style: 'gazette',
          look: gazetteLook,
          gazette: GAZETTE,
          chapters: [{ ...chapter, subtitle }],
          pages: [planned],
        }),
        { kind: 'page', page: planned, index: 0, half: null, number: 1 },
      )
      const band = container.querySelector('[data-band]')!
      const note = [...band.children].find((el) => el.textContent === subtitle)!
      const name = band.children[0]!
      const bandPt = (num(band, '--w') / 100) * 595.28
      const widthPt = (num(note, '--share') / 100) * bandPt - 17
      // The note keeps the half the band gives it (a literal: a band that gives it less would clip it), and the
      // two estimated texts together fit the band with their padding.
      expect(BAND_LEFT_SHARE).toBe(0.55)
      expect(num(note, '--share')).toBeCloseTo(45, 5)
      expect(num(note, '--fs')).toBeGreaterThanOrEqual(7)
      expect(subtitle.length * num(note, '--fs') * GLYPH_EM).toBeLessThanOrEqual(widthPt)
      const total =
        (name.textContent ?? '').length * num(name, '--fs') * GLYPH_EM +
        subtitle.length * num(note, '--fs') * GLYPH_EM +
        2 * 17
      expect(total).toBeLessThanOrEqual(bandPt)
      unmount()
    }
  })

  it('sets the guest book as the readers’ letters, each message followed by its author on one line', () => {
    const planned = aPreviewPage('messages', [], [], [], {
      messages: [
        { text: 'Merci pour cette soirée.', author: 'Léa' },
        { text: 'Longue vie aux mariés !', author: null },
      ],
      firstMessages: true,
    })
    const preview = aBookPreview({
      style: 'gazette',
      look: gazetteLook,
      gazette: GAZETTE,
      pages: [planned],
    })
    draw(preview, { kind: 'page', page: planned, index: 0, half: null, number: 1 })

    expect(screen.getByText('Courrier des lecteurs')).toBeVisible()
    expect(screen.getByText('6 mots dans le livre d’or')).toBeVisible()
    expect(screen.getByText('— Léa').className).toMatch(/gzName/)
    expect(screen.queryByText(/^— $/)).toBeNull()
  })

  it('prints the classified ads on the back cover, one box each', () => {
    const preview = aBookPreview({ style: 'gazette', look: gazetteLook, gazette: GAZETTE })
    const { container } = draw(preview, { kind: 'back' })

    expect(container.querySelectorAll('[data-ornament="ad"]')).toHaveLength(3)
    expect(screen.getByText('Petites annonces')).toBeVisible()
  })

  const sheetOf = (planned: ReturnType<typeof aPreviewPage>) =>
    ({ kind: 'page', page: planned, index: 0, half: null, number: 1 }) as const

  it('lists the sections on the back cover, one row each with its page, and says nothing when the book has no gazette', () => {
    const contents = [
      { label: 'I · La soirée', page: 3 },
      { label: 'II · La nuit', page: 9 },
    ]
    const { unmount } = draw(
      aBookPreview({ style: 'gazette', look: gazetteLook, gazette: GAZETTE, contents }),
      { kind: 'back' },
    )
    expect(screen.getByText('I · La soirée')).toBeVisible()
    expect(screen.getByText('II · La nuit')).toBeVisible()
    unmount()

    const { container } = draw(
      aBookPreview({ style: 'gazette', look: gazetteLook, gazette: null, contents }),
      { kind: 'back' },
    )
    expect(container.querySelector('[data-ornament="ad"]')).toBeNull()
    expect(screen.queryByText('I · La soirée')).toBeNull()
  })

  it('adds the line of the editions under the subtitle on the front page when the book has sections, and uses the miniature in the strip', () => {
    const withEditions = { ...GAZETTE, editions: '2 éditions, de 19 h à 23 h' }
    const preview = aBookPreview({ style: 'gazette', look: gazetteLook, gazette: withEditions })
    const { container } = draw(preview, { kind: 'cover' }, 'thumb')

    expect(screen.getByText('2 éditions, de 19 h à 23 h')).toBeVisible()
    expect(container.querySelector('img')).toHaveAttribute('src', preview.cover.photo.thumbUrl)
  })

  it('draws nothing of the masthead when the style is set in columns but the book carries no gazette', () => {
    const preview = aBookPreview({ style: 'gazette', look: gazetteLook, gazette: null })

    expect(draw(preview, { kind: 'cover' }).container.querySelector('[data-ornament]')).toBeNull()
  })

  it('opens a section without a lead photograph: the headline, the facts and the words only', () => {
    const planned = aPreviewPage('chapter', [], [], [], {
      chapter: 0,
      lead: { ...lead, photo: null, byline: null, caption: null },
    })
    const preview = aBookPreview({
      style: 'gazette',
      look: gazetteLook,
      gazette: GAZETTE,
      chapters: [chapter],
      pages: [planned],
    })
    const { container } = draw(preview, sheetOf(planned))

    expect(screen.getByText('La soirée')).toBeVisible()
    expect(container.querySelector('[data-ornament="frame"]')).toBeNull()
    expect(screen.getByText(chapter.brief.join(' '))).toBeVisible()
    expect(screen.getByText('Vive les mariés !')).toBeVisible()
  })

  it('draws nothing for a section that the plan does not have, or without a gazette', () => {
    const planned = aPreviewPage('chapter', [], [], [], { chapter: 4 })
    const missing = aBookPreview({
      style: 'gazette',
      look: gazetteLook,
      gazette: GAZETTE,
      chapters: [chapter],
      pages: [planned],
    })
    expect(draw(missing, sheetOf(planned)).container.querySelector('[data-band]')).toBeNull()

    const own = aPreviewPage('chapter', [], [], [], { chapter: 0 })
    const bare = aBookPreview({
      style: 'gazette',
      look: gazetteLook,
      gazette: null,
      chapters: [chapter],
      pages: [own],
    })
    expect(draw(bare, sheetOf(own)).container.querySelector('[data-band]')).toBeNull()
  })

  it('crops the lead photograph into its box, keeps its credit line and shows no caption where the page has none', () => {
    const photo = aPreviewPhoto('p1', { caption: 'Le gâteau' })
    const planned = aPreviewPage('chapter', [photo], [], [], {
      chapter: 0,
      lead: { ...lead, caption: null, columns: null, words: [] },
    })
    const preview = aBookPreview({
      style: 'gazette',
      look: gazetteLook,
      gazette: GAZETTE,
      chapters: [chapter],
      pages: [planned],
    })
    const { container } = draw(preview, sheetOf(planned), 'thumb')

    expect(container.querySelector('[data-ornament="frame"] img')).toHaveAttribute(
      'src',
      photo.thumbUrl,
    )
    expect(screen.getByText(photo.byline)).toBeVisible()
    expect(screen.queryByText('Le gâteau')).toBeNull()
    expect(container.querySelector('[data-lead-columns]')).toBeNull()
  })

  const opening = (slot: { autoFocal: { x: number; y: number } | null }) => {
    const planned = aPreviewPage(
      'chapter',
      [aPreviewPhoto('p1', { caption: 'Le gâteau', width: 1200, height: 1600 })],
      [],
      [
        {
          x: 7,
          y: 25,
          w: 86,
          h: 51,
          contain: false,
          hero: true,
          caption: { room: 0, box: null, credit: 'below' },
          ...slot,
        },
      ],
      { chapter: 0, lead },
    )
    const preview = aBookPreview({
      style: 'gazette',
      look: gazetteLook,
      gazette: GAZETTE,
      chapters: [chapter],
      pages: [planned],
    })
    return draw(preview, sheetOf(planned)).container
  }

  it('aims the lead photograph on the automatic point when the host gave none, as the PDF crops it', () => {
    const img = opening({ autoFocal: { x: 0.5, y: 0.2 } }).querySelector(
      '[data-ornament="frame"] img',
    ) as HTMLElement

    expect(img.style.objectPosition).not.toBe('')
  })

  it('shrinks no line of the front page further than the PDF does', () => {
    opening({ autoFocal: null })

    expect(screen.getByText(chapter.title)).toHaveAttribute('data-fit-min', '20')
    expect(screen.getByText(chapter.brief.join(' '))).toHaveAttribute('data-fit-min', '7.5')
    expect(screen.getByText('Photo : Léa, 21:47')).toHaveAttribute('data-fit-min', '6')
    expect(screen.getByText('Le gâteau')).toHaveAttribute('data-fit-min', '8')
  })

  it('shows the count of the letters on the first page of the guest book only', () => {
    const next = aPreviewPage('messages', [], [], [], {
      messages: [{ text: 'Merci.', author: 'Léa' }],
      firstMessages: false,
    })
    draw(
      aBookPreview({ style: 'gazette', look: gazetteLook, gazette: GAZETTE, pages: [next] }),
      sheetOf(next),
    )

    expect(screen.getByText('Courrier des lecteurs')).toBeVisible()
    expect(screen.queryByText('6 mots dans le livre d’or')).toBeNull()
  })

  it('sets the thanks as the masthead box, and the sign-off on the closing page', () => {
    const thanks = aPreviewPage('thanks')
    const end = aPreviewPage(
      'end',
      [],
      [
        { x: 20, y: 60, w: 60, h: 20 },
        { x: 20, y: 85, w: 60, h: 5 },
      ],
    )
    const preview = aBookPreview({
      style: 'gazette',
      look: gazetteLook,
      gazette: GAZETTE,
      thanks: { ...aBookPreview().thanks, heading: 'Merci à 2 photographes' },
      pages: [thanks, end],
    })
    const first = draw(preview, sheetOf(thanks))
    expect(screen.getByText('L’ours')).toBeVisible()
    expect(screen.getByText('Merci à 2 photographes')).toBeVisible()
    expect(screen.getByText('Léa')).toBeVisible()
    expect(screen.getByText('Fabrication : EventSlide')).toBeVisible()
    first.unmount()

    draw(preview, sheetOf(end))
    expect(screen.getByText('À la prochaine !')).toBeVisible()
  })
})

describe('BookPageView, Riso (spec 46, B5)', () => {
  const RISO = {
    thanks: 'Merci',
    bye: 'À la prochaine',
    proof: 'Épreuve : le bleu, la couleur de la soirée et leur recouvrement.',
    light: false,
    shadow: '#a02050',
    overlap: '#2c1964',
  }
  const risoLook = {
    ...aBookPreview().look,
    mount: 'duotone' as const,
    cover: 'duotone' as const,
    captionStyle: 'plain' as const,
    chapterOpener: 'flat' as const,
  }
  const chapter = {
    index: 1,
    numeral: 'II',
    hour: '21',
    title: 'La soirée',
    subtitle: 'de 19 h à 22 h · 4 photos',
    firstPage: 3,
    printed: { title: true, subtitle: true },
    series: 'Série 2',
    stickers: '12 vignettes',
    brief: [],
  }
  const risoPreview = (overrides: Partial<BookPreviewDto> = {}): BookPreviewDto =>
    aBookPreview({ style: 'riso', look: risoLook, riso: RISO, chapters: [chapter], ...overrides })

  it('prints the cover title twice, the second ink under the blue, and a disc over the photograph', () => {
    const { container } = draw(risoPreview(), { kind: 'cover' })

    expect(screen.getAllByText('Mariage')).toHaveLength(2)
    expect(container.querySelector('[data-ornament="doubled"]')).not.toBeNull()
    expect(container.querySelector('[data-ornament="disc"]')).not.toBeNull()
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      risoPreview().cover.photo.displayUrl,
    )
  })

  it('keeps the disc multiplied on a dark theme and covers the blue at 92 % on a light one', () => {
    const dark = draw(risoPreview(), { kind: 'cover' })
    expect(dark.container.querySelector('[data-ornament="disc"]')!.className).not.toMatch(
      /rsDiscLight/,
    )
    dark.unmount()
    const light = draw(risoPreview({ riso: { ...RISO, light: true } }), { kind: 'cover' })
    expect(light.container.querySelector('[data-ornament="disc"]')!.className).toMatch(
      /rsDiscLight/,
    )
  })

  it('opens a chapter on the flat colour with its number hollow and its name printed twice', () => {
    const planned = aPreviewPage('chapter', [], [], [], { chapter: 0 })
    const preview = risoPreview({ pages: [planned] })
    const { container } = draw(preview, {
      kind: 'page',
      page: planned,
      index: 0,
      half: null,
      number: 1,
    })

    expect(container.querySelector('[data-ornament="flat"]')).not.toBeNull()
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.getAllByText('La soirée')).toHaveLength(2)
    expect(screen.getByText('de 19 h à 22 h · 4 photos')).toBeVisible()
  })

  it('gives a lone photograph its rank behind it and a disc, and a shared page neither', () => {
    const lone = aPreviewPage(
      'single',
      [aPreviewPhoto('p1', { author: 'Léa', time: '21:47', photoNumber: 17 })],
      [],
      [
        {
          x: 7,
          y: 10,
          w: 86,
          h: 70,
          contain: true,
          hero: true,
          caption: { room: 0, box: null, credit: null },
        },
      ],
    )
    const single = draw(risoPreview({ pages: [lone] }), {
      kind: 'page',
      page: lone,
      index: 0,
      half: null,
      number: 1,
    })
    expect(screen.getByText('17')).toBeInTheDocument()
    expect(screen.getByText('Léa, 21:47')).toBeVisible()
    expect(single.container.querySelector('[data-ornament="disc"]')).not.toBeNull()
    single.unmount()

    const duo = aPreviewPage(
      'duo',
      [
        aPreviewPhoto('p1', { author: 'Léa', photoNumber: 3 }),
        aPreviewPhoto('p2', { photoNumber: 4 }),
      ],
      [],
      [
        {
          x: 7,
          y: 10,
          w: 40,
          h: 40,
          contain: true,
          hero: false,
          caption: { room: 0, box: null, credit: null },
        },
        {
          x: 53,
          y: 10,
          w: 40,
          h: 40,
          contain: true,
          hero: false,
          caption: { room: 0, box: null, credit: null },
        },
      ],
    )
    const shared = draw(risoPreview({ pages: [duo] }), {
      kind: 'page',
      page: duo,
      index: 0,
      half: null,
      number: 1,
    })
    expect(shared.container.querySelector('[data-ornament="disc"]')).toBeNull()
    expect(screen.queryByText('3')).toBeNull()
  })

  it('sets the back cover on the blue, with the control strip on a dark theme and none on a light one', () => {
    const dark = draw(risoPreview(), { kind: 'back' })
    expect(dark.container.querySelector('[data-ornament="strip"]')).not.toBeNull()
    expect(screen.getByText(RISO.proof)).toBeVisible()
    dark.unmount()
    const light = draw(risoPreview({ riso: { ...RISO, light: true } }), { kind: 'back' })
    expect(light.container.querySelector('[data-ornament="strip"]')).toBeNull()
    expect(screen.queryByText(RISO.proof)).toBeNull()
    expect(screen.getByText('Mariage')).toBeVisible()
  })

  it('prints the thanks and the farewell twice, from the words the server sends', () => {
    const thanks = aPreviewPage('thanks', [], [], [])
    const end = aPreviewPage('end', [], [], [])
    const preview = risoPreview({ pages: [thanks, end], closingNotes: ['Fait avec soin'] })
    draw(preview, { kind: 'page', page: thanks, index: 0, half: null, number: 1 })
    expect(screen.getAllByText('Merci')).toHaveLength(2)
  })

  it('closes a Riso book with the farewell and the closing notes', () => {
    const end = aPreviewPage('end', [], [], [])
    const preview = risoPreview({ pages: [end], closingNotes: ['Fait avec soin'] })
    draw(preview, { kind: 'page', page: end, index: 0, half: null, number: 1 })
    expect(screen.getByText('Fait avec soin')).toBeVisible()
  })

  const sheetOf = (planned: BookPreviewDto['pages'][number]): Sheet => ({
    kind: 'page',
    page: planned,
    index: 0,
    half: null,
    number: 1,
  })

  it('shrinks the offset of a long title so that its two inks stay readable', () => {
    const long = 'Le grand mariage de Camille et de Sacha, en juin'
    const planned = aPreviewPage('title', [], [], [])
    const { container } = draw(
      risoPreview({ pages: [planned], cover: { ...risoPreview().cover, title: long } }),
      sheetOf(planned),
    )

    const title = container.querySelector<HTMLElement>('[data-ornament="doubled"]')!
    expect(title.style.getPropertyValue('--off')).toBe('0.6')
    expect(screen.getAllByText(long)).toHaveLength(2)
  })

  it('offsets a short title by 1.2 mm', () => {
    const planned = aPreviewPage('title', [], [], [])
    const { container } = draw(risoPreview({ pages: [planned] }), sheetOf(planned))

    expect(
      container
        .querySelector<HTMLElement>('[data-ornament="doubled"]')!
        .style.getPropertyValue('--off'),
    ).toBe('1.2')
  })

  it('bleeds a full page photograph over the paper and labels it on the strip, with the miniature in the strip of the book', () => {
    const full = aPreviewPage(
      'full',
      [aPreviewPhoto('p1', { author: null, time: '22:05' })],
      [],
      [
        {
          x: 0,
          y: 0,
          w: 100,
          h: 100,
          contain: false,
          hero: false,
          caption: { room: 0, box: null, credit: null },
        },
      ],
    )
    const { container } = draw(risoPreview({ pages: [full] }), sheetOf(full), 'thumb')

    expect(container.querySelector('img')).toHaveAttribute('src', aPreviewPhoto('p1').thumbUrl)
    expect(screen.getByText('22:05')).toBeVisible()
  })

  it('writes the caption of a lone photograph under it, and none for a photograph that has no caption', () => {
    const slots = [
      {
        x: 7,
        y: 10,
        w: 86,
        h: 70,
        contain: false,
        hero: true,
        caption: { room: 30, box: { x: 0, y: 0, w: 0, h: 26 }, credit: null },
      },
    ]
    const withCaption = aPreviewPage(
      'single',
      [aPreviewPhoto('p1', { caption: 'Le bouquet' })],
      [],
      slots,
    )
    const first = draw(risoPreview({ pages: [withCaption] }), sheetOf(withCaption))
    expect(screen.getByText('Le bouquet')).toBeVisible()
    first.unmount()

    const bare = aPreviewPage('single', [aPreviewPhoto('p2', { caption: null })], [], slots)
    draw(risoPreview({ pages: [bare] }), sheetOf(bare))
    expect(screen.queryByText('Le bouquet')).toBeNull()
  })

  it('draws nothing for a chapter the plan does not have', () => {
    const planned = aPreviewPage('chapter', [], [], [], { chapter: 9 })
    const { container } = draw(risoPreview({ pages: [planned] }), sheetOf(planned))

    expect(container.querySelector('[data-ornament="flat"]')).toBeNull()
    expect(container.querySelector('i:not([class])')).toBeNull()
  })

  it('opens the first chapter when the page does not name one', () => {
    const planned = aPreviewPage('chapter', [], [], [], { chapter: null })
    const first = { ...chapter, index: 0, title: 'Le début' }
    draw(risoPreview({ pages: [planned], chapters: [first] }), sheetOf(planned))

    expect(screen.getAllByText('Le début')).toHaveLength(2)
  })

  it('draws a book without the words of the server as a plain print, never a disc over a missing colour', () => {
    const lone = aPreviewPage(
      'single',
      [aPreviewPhoto('p1')],
      [],
      [
        {
          x: 7,
          y: 10,
          w: 86,
          h: 70,
          contain: true,
          hero: true,
          caption: { room: 0, box: null, credit: null },
        },
      ],
    )
    const chapterPage = aPreviewPage('chapter', [], [], [], { chapter: 0 })
    const preview = risoPreview({ riso: null, pages: [lone, chapterPage] })

    for (const planned of preview.pages) {
      const { container, unmount } = draw(preview, sheetOf(planned))
      expect(container.querySelector('.rsDiscLight')).toBeNull()
      unmount()
    }
    const cover = draw(preview, { kind: 'cover' })
    expect(cover.container.querySelector('[data-ornament="disc"]')!.className).not.toMatch(
      /rsDiscLight/,
    )
    cover.unmount()
    draw(preview, { kind: 'back' })
    expect(screen.queryByText(RISO.proof)).toBeNull()
  })
})

describe('BookPageView, the pages the host adds (spec 47, 4.9)', () => {
  const boxes = [
    { x: 20, y: 32, w: 60, h: 36 },
    { x: 25, y: 72, w: 50, h: 6 },
  ]

  it('writes the dedication in italic with the signature under it', () => {
    const dedication = aPreviewPage('dedication', [], boxes, [], {
      dedication: { text: 'Pour Mamie Jo', signature: 'Camille & Sacha' },
    })
    const preview = aBookPreview({ pages: [dedication] })
    draw(preview, page(preview, 'dedication'))

    expect(screen.getByText('Pour Mamie Jo').className).toMatch(/italic/)
    expect(screen.getByText('Camille & Sacha')).toBeVisible()
  })

  it('draws nothing for a dedication page the preview carries no words for', () => {
    const preview = aBookPreview({ pages: [aPreviewPage('dedication', [], boxes)] })
    expect(draw(preview, page(preview, 'dedication')).container.querySelector('p')).toBeNull()
  })

  it('writes a page of text: its title, then its words', () => {
    const textPage = aPreviewPage('textPage', [], boxes, [], {
      textPage: { title: 'Le programme', text: 'Brunch à onze heures' },
    })
    const preview = aBookPreview({ pages: [textPage] })
    draw(preview, page(preview, 'textPage'))

    expect(screen.getByText('Le programme')).toBeVisible()
    expect(screen.getByText('Brunch à onze heures')).toBeVisible()
  })

  it('draws nothing for a page of text the preview carries no words for', () => {
    const preview = aBookPreview({ pages: [aPreviewPage('textPage', [], boxes)] })
    expect(draw(preview, page(preview, 'textPage')).container.querySelector('p')).toBeNull()
  })

  it('keeps the lines of the dedication and of a page of text, as the PDF sets them', () => {
    const typed = 'Chers amis,\n\nMerci.'
    for (const [template, preview] of [
      [
        'dedication',
        aBookPreview({
          pages: [
            aPreviewPage('dedication', [], boxes, [], {
              dedication: { text: typed, signature: '' },
            }),
          ],
        }),
      ],
      [
        'textPage',
        aBookPreview({
          pages: [
            aPreviewPage('textPage', [], boxes, [], { textPage: { title: '', text: typed } }),
          ],
        }),
      ],
    ] as const) {
      const { container, unmount } = draw(preview, page(preview, template))
      const words = [...container.querySelectorAll('p')].find((p) => p.textContent === typed)!
      expect(words.className).toMatch(/pre/)
      unmount()
    }
  })

  it('writes the host line of the closing page, above the notes', () => {
    const preview = aBookPreview({
      closingNotes: ['2 vidéos ne figurent pas dans ce livre'],
      endNote: { text: 'À l’année prochaine', box: { x: 15, y: 18, w: 70, h: 19 } },
    })
    draw(preview, page(preview, 'end'))

    expect(screen.getByText('À l’année prochaine').className).toMatch(/pre/)
    expect(screen.getByText('À l’année prochaine')).toBeVisible()
    expect(screen.getByText('2 vidéos ne figurent pas dans ce livre')).toBeVisible()
  })

  it('writes the closing words on the Riso end page without a photograph, above the notes', () => {
    const preview = aBookPreview({
      style: 'riso',
      closingNotes: ['2 vidéos ne figurent pas dans ce livre'],
      endNote: { text: 'Merci à tous\nLou & Sam', box: { x: 7, y: 52, w: 87, h: 9 } },
    })
    const { container } = draw(preview, page(preview, 'end'))

    const words = [...container.querySelectorAll('p')].find((p) => p.textContent?.includes('Lou'))!
    expect(words.textContent).toBe('Merci à tous\nLou & Sam')
    expect(words.className).toMatch(/pre/)
    // The notes leave it the room, as `draw/riso.ts` does: 130 mm down the 210 mm page.
    const notes = screen.getByText('2 vidéos ne figurent pas dans ce livre').closest('p')!
    expect(Number(notes.style.getPropertyValue('--y'))).toBeCloseTo((130 / 210) * 100)
  })

  it('draws a 2x crop as the cover crop scaled about the frame and clipped to the box, with no object-view-box', () => {
    const slot = {
      x: 8,
      y: 8,
      w: 84,
      h: 84,
      contain: false,
      hero: true,
      caption: { room: 0, box: null, credit: null },
    }
    const photo = aPreviewPhoto('p1', { width: 3000, height: 2000 })
    const zoomed = aPreviewPage(
      'twoStack',
      [photo],
      [],
      [{ ...slot, focal: { x: 0.5, y: 0.5, zoom: 2 } }],
    )
    const preview = aBookPreview({ pages: [zoomed] })
    const { container } = draw(preview, page(preview, 'twoStack'))
    const img = container.querySelector('img') as HTMLElement
    expect(img.style.transform).toBe('scale(2)')
    expect(img.style.transformOrigin).toBe('50% 50%')
    expect(img.style.clipPath).toBe('inset(25%)')
    expect(img.getAttribute('style')).not.toContain('object-view-box')
  })

  it('aims a photograph the host cropped with object-position, and leaves the others alone', () => {
    const slot = {
      x: 8,
      y: 8,
      w: 84,
      h: 84,
      contain: false,
      hero: true,
      caption: { room: 0, box: null, credit: null },
    }
    const photo = aPreviewPhoto('p1', { width: 3000, height: 2000 })
    const aimed = aPreviewPage('twoStack', [photo], [], [{ ...slot, focal: { x: 0, y: 0.5 } }])
    const preview = aBookPreview({ pages: [aimed] })
    const { container } = draw(preview, page(preview, 'twoStack'))
    expect((container.querySelector('img') as HTMLElement).style.objectPosition).toBe('0% 50%')

    const plain = aPreviewPage('twoStack', [photo], [], [slot])
    const other = aBookPreview({ pages: [plain] })
    const { container: untouched } = draw(other, page(other, 'twoStack'))
    expect((untouched.querySelector('img') as HTMLElement).style.objectPosition).toBe('')
  })
})

describe('BookPageView, the host aimed crop in every style that crops (spec 47, 4.10)', () => {
  const base = aBookPreview().look
  const slotOf = (box: { x: number; y: number; w: number; h: number }, aimed: boolean) => ({
    ...box,
    contain: false,
    hero: true,
    ...(aimed ? { focal: { x: 0, y: 0.5 } } : {}),
    caption: { room: 0, box: null, credit: null },
  })
  const positions = (container: HTMLElement): string[] =>
    [...container.querySelectorAll('img')].map((img) => img.style.objectPosition)
  const photo = aPreviewPhoto('p1', { width: 3000, height: 2000 })

  it('aims the two halves of a double-page photograph', () => {
    const wide = aPreviewPage(
      'wide',
      [photo],
      [],
      [{ ...slotOf({ x: 0, y: 0, w: 100, h: 100 }, false), focal: { x: 0.5, y: 0 } }],
      {
        span: 2,
      },
    )
    const preview = aBookPreview({ pages: [wide] })
    const { container } = draw(preview, {
      kind: 'page',
      page: wide,
      index: 0,
      half: 'left',
      number: 1,
    })
    // A 2:1 box on a 3:2 photograph: the whole width is shown, the point only moves it up and down.
    expect(positions(container)).toEqual(['50% 0%'])
    const tall = aPreviewPhoto('p2', { width: 2000, height: 3000 })
    const high = aPreviewPage(
      'wide',
      [tall],
      [],
      [{ ...slotOf({ x: 0, y: 0, w: 100, h: 100 }, false), focal: { x: 0.5, y: 1 } }],
      {
        span: 2,
      },
    )
    const other = aBookPreview({ pages: [high] })
    const right = draw(other, { kind: 'page', page: high, index: 0, half: 'right', number: 2 })
    expect(positions(right.container)).toEqual(['50% 100%'])
  })

  it('aims a double-page photograph around the automatic point, even on a mount that holds its prints whole', () => {
    const wide = aPreviewPage(
      'wide',
      [photo],
      [],
      [
        {
          ...slotOf({ x: 0, y: 0, w: 100, h: 100 }, false),
          contain: true,
          autoFocal: { x: 0.5, y: 0 },
        },
      ],
      { span: 2 },
    )
    const look = { ...base, mount: 'frame' as const }
    const preview = aBookPreview({ style: 'planche', look, pages: [wide] })
    const { container } = draw(preview, {
      kind: 'page',
      page: wide,
      index: 0,
      half: 'left',
      number: 1,
    })
    expect(positions(container)).toEqual(['50% 0%'])
  })

  it("stops Riso's double page above its strip of paper, as the PDF does", () => {
    const wide = aPreviewPage(
      'wide',
      [aPreviewPhoto('p1', { width: 3000, height: 2000, caption: 'Le toast' })],
      [],
      [{ ...slotOf({ x: 0, y: 0, w: 100, h: 100 }, false), autoFocal: { x: 0.5, y: 0.4 } }],
      { span: 2 },
    )
    const look = { ...base, mount: 'duotone' as const }
    const preview = aBookPreview({ style: 'riso', look, pages: [wide] })
    const { container } = draw(preview, {
      kind: 'page',
      page: wide,
      index: 0,
      half: 'right',
      number: 2,
    })
    const img = container.querySelector<HTMLImageElement>('img[class*="wideImage"]')!
    expect(Number.parseFloat(img.style.blockSize)).toBeCloseTo((196 / 210) * 100, 3)
    // Aimed in the 420 x 196 mm box that is left, not in the whole spread (which would give 10%).
    expect(Number.parseFloat(img.style.objectPosition.split(' ')[1]!)).toBeCloseTo(100 / 6, 3)
    expect(screen.getByText('Le toast').className).not.toMatch(/wideCaption/)
  })

  it("shrinks a long caption to stay inside Riso's strip at the foot of the page", () => {
    const caption = 'Pluie de confettis à la sortie de la mairie '.repeat(5)
    const wide = aPreviewPage('wide', [aPreviewPhoto('p1', { caption })], [], [], { span: 2 })
    const look = { ...base, mount: 'duotone' as const }
    const preview = aBookPreview({ style: 'riso', look, pages: [wide] })
    const { container } = draw(preview, {
      kind: 'page',
      page: wide,
      index: 0,
      half: 'right',
      number: 2,
    })
    const text = container.querySelector<HTMLElement>('p')!
    expect(Number(text.style.getPropertyValue('--fs'))).toBeLessThan(10)
  })

  it('aims the Riso photographs, on a shared page and on a full one', () => {
    const look = { ...base, mount: 'duotone' as const, captionStyle: 'plain' as const }
    const shared = aPreviewPage(
      'twoStack',
      [photo],
      [],
      [slotOf({ x: 8, y: 8, w: 40, h: 40 }, true)],
    )
    const preview = aBookPreview({ style: 'riso', look, pages: [shared] })
    const { container } = draw(preview, page(preview, 'twoStack'))
    expect(positions(container)).toContain('0% 50%')
    const full = aPreviewPage('full', [photo], [], [slotOf({ x: 0, y: 0, w: 100, h: 100 }, true)])
    const bleeding = aBookPreview({ style: 'riso', look, pages: [full] })
    const fullView = draw(bleeding, page(bleeding, 'full'))
    expect(positions(fullView.container)).toContain('0% 50%')
  })

  it('leaves a Riso photograph the host did not aim alone', () => {
    const look = { ...base, mount: 'duotone' as const, captionStyle: 'plain' as const }
    const shared = aPreviewPage(
      'twoStack',
      [photo],
      [],
      [slotOf({ x: 8, y: 8, w: 40, h: 40 }, false)],
    )
    const preview = aBookPreview({ style: 'riso', look, pages: [shared] })
    const { container } = draw(preview, page(preview, 'twoStack'))
    expect(positions(container).every((value) => value === '')).toBe(true)
  })

  it('aims the frames of a contact sheet, a crop to a box of its own shape', () => {
    const look = { ...base, mount: 'frame' as const, captionStyle: 'plain' as const }
    const sheet = aPreviewPage(
      'contactSheet',
      [photo],
      [
        { x: 9, y: 4, w: 40, h: 3 },
        { x: 9, y: 5, w: 40, h: 3 },
        { x: 9, y: 6, w: 40, h: 3 },
        { x: 9, y: 7, w: 40, h: 3 },
      ],
      [slotOf({ x: 9, y: 17, w: 12, h: 12 }, true)],
      { sheet: { plate: 'Planche 1', views: '1 vue', hours: '21:00' } },
    )
    const preview = aBookPreview({ style: 'planche', look, pages: [sheet] })
    const { container } = draw(preview, page(preview, 'contactSheet'))
    expect(positions(container)).toContain('0% 50%')
  })

  it('aims a polaroid and leaves an unaimed one alone', () => {
    const look = { ...base, polaroid: true, mount: 'polaroid' as const }
    const aimed = aPreviewPage(
      'twoSide',
      [photo],
      [],
      [slotOf({ x: 8, y: 17, w: 41, h: 66 }, true)],
    )
    const preview = aBookPreview({ style: 'souvenir', look, pages: [aimed] })
    const { container } = draw(preview, page(preview, 'twoSide'))
    expect(positions(container).some((value) => value.endsWith('%'))).toBe(true)
    const plain = aPreviewPage(
      'twoSide',
      [photo],
      [],
      [slotOf({ x: 8, y: 17, w: 41, h: 66 }, false)],
    )
    const untouched = aBookPreview({ style: 'souvenir', look, pages: [plain] })
    expect(positions(draw(untouched, page(untouched, 'twoSide')).container)).toEqual([''])
  })
})

describe('BookPageView, the mission pages (spec 49)', () => {
  const boxes = [
    { x: 10, y: 8, w: 80, h: 4 },
    { x: 10, y: 14, w: 80, h: 12 },
    { x: 10, y: 88, w: 80, h: 4 },
  ]
  const mission = (prompt: string | null, others: string | null) => ({
    kicker: 'Mission',
    prompt,
    answers: '7 réponses',
    others,
  })
  const withPage = (template: string, extra: Partial<Parameters<typeof aPreviewPage>[4]>) => {
    const base = aBookPreview()
    const preview = {
      ...base,
      pages: [aPreviewPage(template, [], boxes, [], extra), ...base.pages],
    }
    return { preview, sheet: page(preview, template) }
  }

  it('writes the label, the guests’ prompt and the count on the opening', () => {
    const { preview, sheet } = withPage('missionOpen', {
      mission: mission('Un selfie avec les mariés', null),
    })
    draw(preview, sheet)
    expect(screen.getByText('Mission')).toBeVisible()
    expect(screen.getByText('Un selfie avec les mariés')).toBeVisible()
    expect(screen.getByText('7 réponses')).toBeVisible()
  })

  it('writes what the sheet leaves out instead of the count, and prints nothing for a prompt that cannot be read', () => {
    const { preview, sheet } = withPage('missionSheet', { mission: mission(null, 'et 2 autres') })
    draw(preview, sheet)
    expect(screen.getByText('et 2 autres')).toBeVisible()
    expect(screen.queryByText('7 réponses')).toBeNull()
  })

  it('writes no note on a sheet that shows every answer', () => {
    const { preview, sheet } = withPage('missionSheet', { mission: mission('Un selfie', null) })
    draw(preview, sheet)
    expect(screen.queryByText('7 réponses')).toBeNull()
  })

  it('sets the Magazine’s mission left and the others’ centred', () => {
    const left = withPage('missionOpen', { mission: mission('Un selfie', null) })
    const magazine = { ...left.preview, style: 'magazine' as const }
    draw(magazine, page(magazine, 'missionOpen'))
    expect(screen.getByText('Un selfie').className).toMatch(/left/)
  })

  it.each(['missionOpen', 'missionSheet'])(
    'shows no heart badge on a %s page, as the PDF prints none (spec 53, P13)',
    (template) => {
      const slot = {
        x: 12,
        y: 40,
        w: 76,
        h: 51,
        contain: false,
        hero: true,
        caption: { room: 0, box: null, credit: null },
      }
      const base = aBookPreview()
      const preview = {
        ...base,
        style: 'magazine' as const,
        look: { ...base.look, fullBleed: true, mount: 'none' as const },
        pages: [aPreviewPage(template, [aPreviewPhoto('p1', { hearts: 9 })], boxes, [slot])],
      }
      const { container } = draw(preview, page(preview, template))
      expect(container.querySelector('img')).not.toBeNull()
      expect(screen.queryByText('♥ 9')).toBeNull()
    },
  )

  it('draws only the photographs when the plan carries no words for the mission', () => {
    const { preview, sheet } = withPage('missionOpen', {})
    draw(preview, sheet)
    expect(screen.queryByText('Mission')).toBeNull()
  })
})

describe('BookPageView, the endpapers (spec 49)', () => {
  const FLAT = { ground: '#dcd9d0', texture: 'folds', mark: '#c0bdb5' } as const
  const withKind = (
    kind: 'colour' | 'pattern' | 'mosaic',
    over: Partial<NonNullable<BookPreviewDto['endpapers']>> = {},
    cells: readonly number[] = [],
  ): BookPreviewDto =>
    aBookPreview({
      endpapers: {
        kind,
        variant: 0,
        flat: FLAT,
        ink: '#2b2622',
        tileUrls: ['/t/a', '/t/b'],
        ...over,
      },
      pages: [aPreviewPage('endpaper', [], [], [], { endpaper: { leaf: 0, cells } })],
    })

  it.each(['folds', 'dots', 'plain'] as const)(
    'draws a flat colour with its %s texture',
    (texture) => {
      const preview = withKind('colour', { flat: { ...FLAT, texture } })
      const { container } = draw(preview, page(preview, 'endpaper'))
      const flat = container.querySelector<HTMLElement>('[data-endpaper="colour"]')!
      expect(flat).toHaveAttribute('data-texture', texture)
      expect(flat.style.getPropertyValue('--ep-ground')).toBe(FLAT.ground)
      expect(flat.className).toContain(texture === 'plain' ? 'flat' : texture)
    },
  )

  it.each([0, 1, 2] as const)(
    'draws the marbled paper, motif %s, as a repeated cell of 21 mm',
    (variant) => {
      const preview = withKind('pattern', { variant })
      const { container } = draw(preview, page(preview, 'endpaper'))
      const root = container.querySelector('[data-endpaper="pattern"]')!
      expect(root).toHaveAttribute('data-variant', String(variant))
      expect(root.querySelector('pattern')).toHaveAttribute('width', '21')
      expect(root.querySelectorAll('pattern > *').length).toBeGreaterThan(1)
    },
  )

  it('draws a mosaic as the cells say, each a small image of the book', () => {
    const cells = Array.from({ length: 441 }, (_, i) => i % 2)
    const preview = withKind('mosaic', {}, cells)
    const { container } = draw(preview, page(preview, 'endpaper'))
    const tiles = container.querySelectorAll('[data-endpaper="mosaic"] img')
    expect(tiles).toHaveLength(441)
    expect(tiles[0]).toHaveAttribute('src', '/t/a')
    expect(tiles[1]).toHaveAttribute('src', '/t/b')
    expect([...tiles].every((tile) => tile.getAttribute('alt') === '')).toBe(true)
  })

  it('draws nothing for a page the preview gave no endpaper to', () => {
    const preview = aBookPreview({
      endpapers: null,
      pages: [aPreviewPage('endpaper', [], [], [], { endpaper: null })],
    })
    const { container } = draw(preview, page(preview, 'endpaper'))
    expect(container.querySelector('[data-endpaper]')).toBeNull()
  })
})

describe('BookPageView, the guest book as objects (spec 49)', () => {
  const place = (y: number) => ({
    frame: { x: 5.7, y, w: 88.6, h: 40 },
    text: { x: 8.5, y: y + 3.3, w: 54, h: 33 },
    author: { x: 66.6, y: y + 17, w: 24, h: 6.6 },
  })
  const objectPreview = (object: string, messages: { text: string; author: string | null }[]) => {
    const base = aBookPreview()
    return aBookPreview({
      look: { ...base.look, guestbook: object },
      pages: [
        aPreviewPage('messages', [], [], [], {
          firstMessages: true,
          messages,
          guestbookPlaces: [place(12.4), place(55.2)].slice(0, Math.max(1, messages.length)),
        }),
      ],
    })
  }

  it.each(['postcards', 'letters', 'cards', 'pencil', 'back'])(
    'draws every message of a %s page on its own sheet, with its author, under the heading',
    (object) => {
      const preview = objectPreview(object, [
        { text: 'Bravo les mariés', author: 'Zoé' },
        { text: 'Merci pour tout', author: null },
      ])
      const { container } = draw(preview, page(preview, 'messages'))

      expect(screen.getByText(preview.texts.guestbook)).toBeVisible()
      expect(screen.getByText('Bravo les mariés')).toBeVisible()
      expect(screen.getByText('Merci pour tout')).toBeVisible()
      expect(screen.getByText(object === 'postcards' ? 'Zoé' : '— Zoé')).toBeVisible()
      expect(container.querySelectorAll('[data-object] > div')).toHaveLength(2)
    },
  )

  it('sets a dark page’s sheets in cream (Album noir)', () => {
    const preview = {
      ...objectPreview('cards', [{ text: 'Bravo', author: null }]),
      style: 'noir' as const,
    }
    const { container } = draw(preview, page(preview, 'messages'))

    expect(container.querySelector('[data-object]')).toHaveAttribute('data-dark', 'true')
  })

  it('flows the messages of a columns page in two columns of one box', () => {
    const preview = objectPreview('columns', [
      { text: 'Bravo\nles mariés', author: 'Zoé' },
      { text: 'Merci', author: null },
    ])
    draw(preview, page(preview, 'messages'))

    expect(screen.getByText('les mariés')).toBeVisible()
    expect(screen.getByText('— Zoé')).toBeVisible()
    expect(screen.getByText('Merci')).toBeVisible()
  })

  it('draws the plain page when the places are absent (the style’s own look)', () => {
    const preview = aBookPreview({
      pages: [
        aPreviewPage('messages', [], [{ x: 10, y: 16, w: 38, h: 34 }], [], {
          messages: [{ text: 'Suite', author: null }],
        }),
      ],
    })
    const { container } = draw(preview, page(preview, 'messages'))

    expect(container.querySelector('[data-object]')).toBeNull()
  })
})

describe('BookPageView, a crop applies to mounted and contained prints too', () => {
  const base = aBookPreview().look
  const looks = {
    corners: { ...NOIR_LOOK },
    frame: {
      ...base,
      mount: 'frame' as const,
      cover: 'roll' as const,
      captionStyle: 'frameNo' as const,
      chapterOpener: 'contact' as const,
    },
    whiteFrame: { ...base, mount: 'whiteFrame' as const },
    sticker: {
      ...base,
      mount: 'sticker' as const,
      cover: 'flatColour' as const,
      captionStyle: 'stickerNo' as const,
      chapterOpener: 'series' as const,
      completionPage: true,
    },
    polaroid: { ...base, polaroid: true, mount: 'polaroid' as const },
    duotone: { ...base, mount: 'duotone' as const, captionStyle: 'plain' as const },
    flat: base,
  }
  const slotOf = (contain: boolean, focal: { x: number; y: number; zoom?: number } | null) => ({
    x: 8,
    y: 8,
    w: 40,
    h: 60,
    contain,
    hero: false,
    ...(focal === null ? {} : { focal }),
    caption: { room: 0, box: null, credit: null },
  })
  // A landscape photograph in a portrait box: the case Pierre reported (Santa framed at 1.7x on corners).
  const photo = aPreviewPhoto('p1', { width: 3000, height: 2000 })
  const drawn = (
    look: keyof typeof looks,
    focal: { x: number; y: number; zoom?: number } | null,
  ) => {
    const planned = aPreviewPage(
      'twoStack',
      [photo],
      [],
      [slotOf(look === 'flat' || look === 'duotone', focal)],
    )
    const preview = aBookPreview({ look: looks[look], pages: [planned] })
    const { container } = draw(preview, page(preview, 'twoStack'))
    return container.querySelector('img') as HTMLElement
  }
  const num = (el: Element | null, name: string): number =>
    Number.parseFloat((el as HTMLElement).style.getPropertyValue(name))

  it.each(Object.keys(looks) as (keyof typeof looks)[])(
    'zooms and clips the print of %s as the dialog’s preview does',
    (look) => {
      const img = drawn(look, { x: 0.5, y: 0.5, zoom: 1.7 })
      expect(img.style.transform).toBe('scale(1.7)')
      // The polaroid’s photograph is covered by its own class; every other print is contained by its class, so says it inline.
      if (look !== 'polaroid') expect(img.style.objectFit).toBe('cover')
    },
  )

  it.each(Object.keys(looks) as (keyof typeof looks)[])(
    'leaves the whole photograph of %s alone without a crop',
    (look) => {
      const img = drawn(look, null)
      expect(img.style.transform).toBe('')
      expect(img.style.objectFit).not.toBe('cover')
    },
  )

  it('makes the mount of corners the shape of the slot, not of the photograph, once cropped', () => {
    const cropped = drawn('corners', { x: 0.5, y: 0.5, zoom: 1.7 }).closest('[data-mount]')
    const whole = drawn('corners', null).closest('[data-mount]')
    expect(num(cropped, '--w') / num(cropped, '--h')).toBeCloseTo(40 / 60, 2)
    expect(num(whole, '--w') / num(whole, '--h')).toBeCloseTo(3 / 2, 2)
  })

  it('lets a contained flat photograph take the framed region’s box', () => {
    const cropped = drawn('flat', { x: 0.5, y: 0.5 })
    expect(num(cropped, '--w') / num(cropped, '--h')).toBeCloseTo(40 / 60, 2)
    expect(cropped.style.objectPosition).toBe('50% 50%')
    const whole = drawn('flat', null)
    expect(num(whole, '--w') / num(whole, '--h')).toBeCloseTo(40 / 60, 2)
  })
})

describe('BookPageView, the automatic point of interest (spec 53, P2)', () => {
  const photo = aPreviewPhoto('p1', { width: 2000, height: 3000 })
  const slot = {
    x: 8,
    y: 8,
    w: 84,
    h: 84,
    contain: false,
    hero: true,
    caption: { room: 0, box: null, credit: null },
  }

  it('aims a cropped photograph at it, and lets the host’s point win', () => {
    const drawnWith = (extra: object) => {
      const planned = aPreviewPage('twoStack', [photo], [], [{ ...slot, ...extra }])
      const preview = aBookPreview({ pages: [planned] })
      const { container } = draw(preview, page(preview, 'twoStack'))
      return (container.querySelector('img') as HTMLElement).style.objectPosition
    }

    expect(drawnWith({ autoFocal: { x: 0.5, y: 0 } })).toBe('50% 0%')
    expect(drawnWith({ autoFocal: { x: 0.5, y: 0 }, focal: { x: 0.5, y: 1 } })).toBe('50% 100%')
    expect(drawnWith({})).toBe('')
  })

  const base = aBookPreview().look
  const covers = [
    ['full bleed', { ...base, cover: 'photoFull' as const }],
    ['the default', base],
    ['noir', { ...base, mount: 'corners' as const, cover: 'cloth' as const }],
    ['planche', { ...base, mount: 'frame' as const, cover: 'roll' as const }],
    ['riso', { ...base, mount: 'duotone' as const, cover: 'duotone' as const }],
    ['type big', { ...base, cover: 'typeBig' as const }],
  ] as const

  it.each(covers)('aims the cover photograph of %s at it', (_name, look) => {
    const tall = aPreviewPhoto('c1', { width: 1000, height: 4000 })
    const shown = (autoFocal: { x: number; y: number } | null) => {
      const preview = aBookPreview({
        look,
        cover: { ...aBookPreview().cover, title: 'T', subtitle: 'S', photo: tall, autoFocal },
      })
      const { container } = draw(preview, { kind: 'cover' })
      return [...container.querySelectorAll('img')].map((img) => img.style.objectPosition)
    }

    expect(shown({ x: 0.5, y: 0 })).toContain('50% 0%')
    expect(shown(null)).not.toContain('50% 0%')
  })

  it('crops each mosaic tile around its own point', () => {
    const preview = aBookPreview({
      endpapers: {
        kind: 'mosaic',
        variant: 0,
        flat: { ground: '#dcd9d0', texture: 'folds', mark: '#c0bdb5' },
        ink: '#000',
        tileUrls: ['/a.jpg', '/b.jpg'],
        tileCrops: [
          { width: 3000, height: 2000, focal: { x: 0, y: 0.5 } },
          { width: 3000, height: 2000, focal: null },
        ],
      },
      pages: [aPreviewPage('endpaper', [], [], [], { endpaper: { leaf: 0, cells: [0, 1] } })],
    })
    const { container } = draw(preview, page(preview, 'endpaper'))

    const tiles = [...container.querySelectorAll<HTMLElement>('[data-endpaper="mosaic"] img')]
    expect(tiles.map((tile) => tile.style.objectPosition)).toEqual(['0% 50%', ''])
  })
})
