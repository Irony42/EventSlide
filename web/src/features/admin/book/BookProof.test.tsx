import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { BookProofItemDto } from '../../../lib/api/dto'
import {
  aBookDraft,
  aBookDraftPreview,
  aPreviewPhoto,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { BookProof } from './BookProof'
import { pointText } from './bookProofText'

const e = fr.bookEditor
const item = (kind: string, more: Partial<BookProofItemDto> = {}): BookProofItemDto => ({
  key: `${kind}:x`,
  kind,
  ...more,
})

const preview = () => {
  const base = aBookDraftPreview()
  return {
    ...base,
    pages: base.pages.map((page) => ({
      ...page,
      photos: page.photos.map((photo) => aPreviewPhoto(photo.id, { author: 'Léa' })),
    })),
  }
}

describe('pointText, the sentence of every kind of point', () => {
  const photo = preview().pages.find((page) => page.photos.length > 0)!.photos[0]!.id
  const cases: readonly [BookProofItemDto, string][] = [
    [item('dpiBlock', { photoIds: [photo], dpi: 79 }), e.dpiBlockTitle],
    [item('dpiWarn', { photoIds: [photo], dpi: 170 }), e.dpiWarnTitle],
    [item('textOverflow', { textKey: 'title' }), e.overflowTitle],
    [item('textOverflow', { textKey: 'chapter:0:title' }), e.overflowTitle],
    [item('textOverflow', { textKey: 'chapter:1:subtitle' }), e.overflowTitle],
    [item('textOverflow', { textKey: 'subtitle' }), e.overflowTitle],
    [item('textOverflow', { textKey: 'dedication' }), e.overflowTitle],
    [item('textOverflow', { textKey: 'unknown' }), e.overflowTitle],
    [item('textOverflow'), e.overflowTitle],
    [item('textPageEmpty'), e.emptyPageTitle],
    [item('captionNoBox', { photoIds: [photo] }), e.captionNoBoxTitle],
    [item('captionTooLong', { photoIds: [photo] }), e.captionLongTitle],
    [item('guestbookOut', { count: 2 }), e.guestbookOutTitle],
    [item('printTooLong', { count: 3 }), e.printTooLongTitle],
    [item('somethingNew'), e.otherTitle],
  ]
  it.each(cases)('says %j with its own title', (point, title) => {
    expect(pointText(fr, point, preview()).title).toBe(title)
    expect(pointText(fr, point, null).title).toBe(title)
  })

  it.each([
    ['title', e.texts.title],
    ['back', e.texts.back],
    ['chapter:1:subtitle', e.texts.chapterSubtitle(2)],
    ['dedication', e.texts.dedication],
    ['dedicationSignature', e.texts.dedicationSignature],
    ['textPageTitle:p7', e.texts.textPageTitle],
    ['textPage:p7', e.texts.textPage],
    ['mission', e.texts.mission],
    ['programme:0:label', e.texts.programmeLabel],
    ['programme:0:place', e.texts.programmePlace],
  ])('names the host’s text %s that the book cannot print in full', (textKey, name) => {
    expect(name).toBeTruthy()
    const said = pointText(fr, item('hostLettersDropped', { textKey }), preview())
    expect(said.title).toBe(e.lettersDroppedTitle)
    expect(said.body).toBe(e.hostLettersBody(name))
    expect(said.body.startsWith(name)).toBe(true)
  })

  it('speaks of « votre légende », not of a guest, when the caption is the host’s own', () => {
    const point = item('captionNoBox', { photoIds: [photo] })
    expect(
      pointText(fr, point, preview(), { [photo]: { mode: 'own', text: 'Ma phrase' } }).body,
    ).toBe(e.captionNoBoxBodyOwn)
    expect(pointText(fr, point, preview(), {}).body).toBe(e.captionNoBoxBody('Léa'))
    expect(pointText(fr, point, preview()).body).toContain('Léa')
    const long = item('captionTooLong', { photoIds: [photo] })
    expect(pointText(fr, long, preview(), { [photo]: { mode: 'own', text: 'x' } }).body).toBe(
      e.captionLongBodyOwn,
    )
  })

  it('names the author of the photograph in the body of a resolution point', () => {
    expect(
      pointText(fr, item('dpiWarn', { photoIds: [photo], dpi: 170 }), preview()).body,
    ).toContain('Léa')
  })
})

describe('BookProof, what each point offers', () => {
  const setup = (proof: ReturnType<typeof aBookDraft>['proof'], locked = false) => {
    const handlers = { onSee: vi.fn(), onFix: vi.fn(), onAck: vi.fn(), onEditText: vi.fn() }
    renderWithProviders(
      <BookProof
        draft={aBookDraft({ proof })}
        preview={preview()}
        locked={locked}
        busy={false}
        {...handlers}
      />,
    )
    return { ...handlers, user: userEvent.setup() }
  }
  const empty = { block: [], check: [], acked: [], ok: [], info: [] }

  it('offers « Revoir » on a point the host left as it is', async () => {
    const acked = item('captionNoBox', { key: 'captionNoBox:p2', photoIds: ['p2'] })
    const { onAck, user } = setup({ ...empty, acked: [acked] })
    await user.click(await screen.findByRole('button', { name: e.checkAgain }))
    expect(onAck).toHaveBeenCalledWith('captionNoBox:p2', false)
  })

  it('offers the layout fix of a resolution point and sends it', async () => {
    const { onFix, user } = setup({
      ...empty,
      check: [item('dpiWarn', { photoIds: ['p1'], dpi: 170, pageId: 'p3' })],
    })
    const buttons = await screen.findAllByRole('button')
    const fix = buttons.find((button) =>
      /mise en page|plus petit|layout/i.test(button.textContent ?? ''),
    )
    expect(fix).toBeDefined()
    await user.click(fix!)
    expect(onFix).toHaveBeenCalled()
  })

  it('offers « Modifier ce texte » on a text that does not fit, and names the text it is about', async () => {
    const { onEditText, user } = setup({
      ...empty,
      block: [item('textOverflow', { key: 'textOverflow:title', textKey: 'title' })],
    })
    await user.click(await screen.findByRole('button', { name: e.proofEditText }))
    expect(onEditText).toHaveBeenCalledWith('title')
  })

  it('offers « Modifier ce texte » on a host’s text that loses letters', async () => {
    const { onEditText, user } = setup({
      ...empty,
      check: [item('hostLettersDropped', { textKey: 'dedication' })],
    })
    await user.click(await screen.findByRole('button', { name: e.proofEditText }))
    expect(onEditText).toHaveBeenCalledWith('dedication')
  })

  it.each(['mission', 'programme:0:label'])(
    'offers no « Modifier ce texte » on %s, which is written outside the book',
    async (textKey) => {
      setup({ ...empty, check: [item('hostLettersDropped', { textKey })] })
      await screen.findByRole('heading', { name: e.proofTitle })
      expect(screen.queryByRole('button', { name: e.proofEditText })).toBeNull()
    },
  )

  it('offers no « Modifier ce texte » on a point that is not about a text, nor on a validated book', async () => {
    setup({ ...empty, block: [item('dpiBlock', { photoIds: ['p1'], dpi: 79 })] })
    await screen.findByRole('heading', { name: e.proofTitle })
    expect(screen.queryByRole('button', { name: e.proofEditText })).toBeNull()
  })

  it('offers no « Modifier ce texte » when the book is validated', async () => {
    setup({ ...empty, block: [item('textOverflow', { textKey: 'title' })] }, true)
    await screen.findByRole('heading', { name: e.proofTitle })
    expect(screen.queryByRole('button', { name: e.proofEditText })).toBeNull()
  })

  it('shows the new photographs as information, not as a point to correct', async () => {
    setup({ ...empty, info: [item('newPhotos', { count: 4 })] })
    expect(await screen.findByRole('heading', { name: e.proofTitle })).toBeVisible()
    expect(screen.queryByRole('button', { name: e.leaveAsIs })).toBeNull()
  })

  it('offers nothing to write when the book is validated', async () => {
    setup(
      { ...empty, check: [item('captionNoBox', { key: 'captionNoBox:p2', photoIds: ['p2'] })] },
      true,
    )
    await screen.findByRole('heading', { name: e.proofTitle })
    expect(screen.queryByRole('button', { name: e.leaveAsIs })).toBeNull()
  })

  it('says every kind of point it is given without breaking', async () => {
    setup({
      ...empty,
      block: [
        item('dpiBlock', { photoIds: ['p1'], dpi: 79 }),
        item('textOverflow', { textKey: 'title' }),
      ],
      check: [
        item('textPageEmpty', { pageId: 'p2' }),
        item('captionTooLong', { photoIds: ['p2'] }),
        item('guestbookOut', { count: 1 }),
        item('printTooLong', { count: 2 }),
        item('mystery'),
      ],
    })
    const tiles = await screen.findByRole('list', { name: e.proofCounts })
    expect(within(tiles).getAllByRole('listitem')).toHaveLength(3)
  })
})

describe('BookProof, which photograph a card is about', () => {
  it('shows the thumbnail and the time of the photograph on each card', async () => {
    const p = preview()
    const ids = p.pages.flatMap((page) => page.photos.map((photo) => photo.id)).slice(0, 2)
    renderWithProviders(
      <BookProof
        draft={aBookDraft({
          proof: {
            block: [],
            check: ids.map((id) =>
              item('captionNoBox', { key: `captionNoBox:${id}`, photoIds: [id] }),
            ),
            acked: [],
            ok: [],
            info: [],
          },
        })}
        preview={p}
        locked={false}
        busy={false}
        onSee={vi.fn()}
        onFix={vi.fn()}
        onAck={vi.fn()}
        onEditText={vi.fn()}
      />,
    )
    const cards = await screen.findAllByRole('listitem')
    const withShot = cards.filter((card) => card.querySelector('figure img') !== null)
    expect(withShot).toHaveLength(2)
    for (const card of withShot) expect(within(card).getByRole('figure')).toHaveTextContent(/\S/)
  })
})
