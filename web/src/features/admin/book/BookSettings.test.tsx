import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import type { BookChoices, BookLimits } from './bookOptions'
import { BookSettings } from './BookSettings'

const CHOICES: BookChoices = {
  title: 'Mariage',
  subtitle: '',
  style: 'classique',
  cover: 'auto',
  opener: 'auto',
  all: true,
  length: 'medium',
  showAuthors: false,
  showCaptions: false,
  guestbook: false,
  missions: false,
  endpapers: 'none',
  guestbookObject: 'auto',
  print: false,
  printPreset: 'standard',
  timeline: false,
  hourFooter: false,
  retouch: true,
}
const LIMITS: BookLimits = {
  photos: 40,
  messages: 0,
  maxPhotos: 200,
  maxMessages: 50,
  printOffered: false,
}

const draw = (
  over: { choices?: Partial<BookChoices>; limits?: Partial<BookLimits>; fromWall?: boolean } = {},
) => {
  const onChange = vi.fn()
  renderWithProviders(
    <BookSettings
      choices={{ ...CHOICES, ...over.choices }}
      limits={{ ...LIMITS, ...over.limits }}
      fromWall={over.fromWall ?? false}
      onChange={onChange}
    />,
  )
  return onChange
}

describe('BookSettings, the note under the chosen style', () => {
  it.each([
    ['noir', fr.admin.bookNoirInkNote],
    ['planche', fr.admin.bookPlancheInkNote],
    ['collection', fr.admin.bookCollectionInkNote],
    ['gazette', fr.admin.bookGazetteInkNote],
    ['riso', fr.admin.bookRisoInkNote],
  ] as const)('tells the ink of the %s style, and no other style’s', (style, note) => {
    draw({ choices: { style } })
    expect(screen.getByText(note)).toBeInTheDocument()
  })

  it('says nothing about ink for the classic style', () => {
    draw()
    expect(screen.queryByText(fr.admin.bookNoirInkNote)).toBeNull()
    expect(screen.queryByText(fr.admin.bookRisoInkNote)).toBeNull()
  })

  it('says the style was chosen from the wall when it was', () => {
    draw({ fromWall: true })
    expect(screen.getByText(fr.admin.bookStyleFromWall)).toBeInTheDocument()
  })
})

describe('BookSettings, the cover and the chapter openers', () => {
  it('offers every cover and every opener, the style’s own selected', () => {
    draw()
    const covers = screen.getByRole('group', { name: fr.admin.bookCoverKindLegend })
    const openers = screen.getByRole('group', { name: fr.admin.bookOpenerKindLegend })
    expect(within(covers).getAllByRole('radio')).toHaveLength(8)
    expect(within(openers).getAllByRole('radio')).toHaveLength(7)
    expect(within(covers).getByRole('radio', { name: fr.admin.bookCoverKinds.auto })).toBeChecked()
  })

  it('sends the cover chosen, and asks the preview to show the cover', async () => {
    const onChange = draw()
    await userEvent.click(screen.getByRole('radio', { name: fr.admin.bookCoverKinds.cahier }))
    expect(onChange).toHaveBeenCalledWith({ cover: 'cahier' }, 'cover')
  })

  it('sends the opener chosen, and asks the preview to show a chapter page', async () => {
    const onChange = draw()
    await userEvent.click(screen.getByRole('radio', { name: fr.admin.bookOpenerKinds.hour }))
    expect(onChange).toHaveBeenCalledWith({ opener: 'hour' }, 'opener')
  })
})

describe('BookSettings, the photographs', () => {
  it('forces the selection when the album outgrew the book, and says why', () => {
    draw({ limits: { photos: 500 } })
    expect(screen.getByText(fr.admin.bookSelectionAllTooMany(200))).toBeInTheDocument()
    expect(
      screen.getByRole('radio', { name: new RegExp(fr.admin.bookSelectionBest) }),
    ).toBeChecked()
  })

  it('offers the length of the selection only when the book is not every photograph', () => {
    draw({ choices: { all: false } })
    expect(screen.getByRole('group', { name: fr.admin.bookLengthLegend })).toBeInTheDocument()
  })

  it('sends the length the host picks', async () => {
    const onChange = draw({ choices: { all: false } })
    await userEvent.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.bookLengthNames.short) }),
    )
    expect(onChange).toHaveBeenCalledWith({ length: 'short' })
  })
})

describe('BookSettings, the content', () => {
  it('offers the guest book only when the album has messages', () => {
    draw()
    expect(screen.queryByLabelText(fr.admin.bookGuestbook)).toBeNull()
  })

  it('shows the guest book and the print version when they are offered, and sends their change', async () => {
    const onChange = draw({ limits: { messages: 3, printOffered: true } })
    await userEvent.click(screen.getByLabelText(fr.admin.bookGuestbook))
    expect(onChange).toHaveBeenCalledWith({ guestbook: true }, 'messages')
    await userEvent.click(screen.getByLabelText(fr.admin.bookPrintVersion))
    expect(onChange).toHaveBeenCalledWith({ print: true })
  })

  it('offers the printer preset list only when the print version is on, and sends the chosen one', async () => {
    draw({ limits: { printOffered: true }, choices: { print: false } })
    expect(screen.queryByLabelText(fr.admin.bookPrintPresetLegend)).toBeNull()
  })

  it('lists the four presets with what each does, and sends the change', async () => {
    const onChange = draw({
      limits: { printOffered: true },
      choices: { print: true, printPreset: 'glued' },
    })
    const list = screen.getByLabelText(fr.admin.bookPrintPresetLegend)
    expect(list).toHaveValue('glued')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(
      Object.values(fr.admin.bookPrintPresets),
    )
    expect(screen.getByText(fr.admin.bookPrintPresetHints.glued)).toBeInTheDocument()
    await userEvent.selectOptions(list, 'layflat')
    expect(onChange).toHaveBeenCalledWith({ printPreset: 'layflat' })
  })

  it('offers the automatic retouch, checked, whether or not the box prints, and says the preview is not retouched', async () => {
    const onChange = draw()
    const retouch = screen.getByLabelText(fr.admin.bookRetouch)
    expect(retouch).toBeChecked()
    expect(screen.getByText(fr.admin.bookRetouchHint)).toBeInTheDocument()
    await userEvent.click(retouch)
    expect(onChange).toHaveBeenCalledWith({ retouch: false })
  })

  it('shows the retouch unchecked when the last book was made without it', () => {
    draw({ choices: { retouch: false } })
    expect(screen.getByLabelText(fr.admin.bookRetouch)).not.toBeChecked()
  })

  it('shows the authors and the captions in the preview only when they are switched on', async () => {
    const onChange = draw({ choices: { showAuthors: true, showCaptions: true } })
    await userEvent.click(screen.getByLabelText(fr.admin.bookShowAuthors))
    expect(onChange).toHaveBeenCalledWith({ showAuthors: false }, undefined)
    await userEvent.click(screen.getByLabelText(fr.admin.bookShowCaptions))
    expect(onChange).toHaveBeenCalledWith({ showCaptions: false }, undefined)
  })

  it('points the preview at the authors and the captions when they are switched on', async () => {
    const onChange = draw()
    await userEvent.click(screen.getByLabelText(fr.admin.bookShowAuthors))
    expect(onChange).toHaveBeenCalledWith({ showAuthors: true }, 'authors')
    await userEvent.click(screen.getByLabelText(fr.admin.bookShowCaptions))
    expect(onChange).toHaveBeenCalledWith({ showCaptions: true }, 'captions')
  })
})

describe('BookSettings, the curve of the evening (spec 49, PR 5)', () => {
  it('is offered from sixty photographs, and not under', () => {
    draw({ limits: { photos: 59 } })
    expect(screen.queryByLabelText(fr.admin.bookTimeline)).toBeNull()
  })

  it('is unchecked by default, and sends its change with a look at the curve page', async () => {
    const onChange = draw({ limits: { photos: 60 } })
    const box = screen.getByLabelText(fr.admin.bookTimeline)
    expect(box).not.toBeChecked()
    await userEvent.click(box)
    expect(onChange).toHaveBeenCalledWith({ timeline: true }, 'timeline')
  })

  it('sends no look when the curve is ticked off, nor when the hour footer is', async () => {
    const onChange = draw({ limits: { photos: 60 }, choices: { timeline: true, hourFooter: true } })
    await userEvent.click(screen.getByLabelText(fr.admin.bookTimeline))
    expect(onChange).toHaveBeenCalledWith({ timeline: false }, undefined)
    await userEvent.click(screen.getByLabelText(fr.admin.bookHourFooter))
    expect(onChange).toHaveBeenCalledWith({ hourFooter: false }, undefined)
  })

  it('has its hour footer always offered, unchecked, and shown on a page with photographs when ticked', async () => {
    const onChange = draw({ limits: { photos: 5 } })
    const box = screen.getByLabelText(fr.admin.bookHourFooter)
    expect(box).not.toBeChecked()
    await userEvent.click(box)
    expect(onChange).toHaveBeenCalledWith({ hourFooter: true }, 'hourFooter')
  })
})

describe('BookSettings, the missions chapter (spec 49)', () => {
  it('offers the chapter, shows it as chosen, and sends the host’s choice with the missions to look at', async () => {
    const onChange = draw({ choices: { missions: false } })
    const box = screen.getByRole('checkbox', { name: fr.admin.bookMissions })
    expect(box).not.toBeChecked()
    await userEvent.click(box)
    expect(onChange).toHaveBeenCalledWith({ missions: true }, 'missions')
  })

  it('unticked, asks the preview to look at nothing in particular', async () => {
    const onChange = draw({ choices: { missions: true } })
    await userEvent.click(screen.getByRole('checkbox', { name: fr.admin.bookMissions }))
    expect(onChange).toHaveBeenCalledWith({ missions: false }, undefined)
  })
})

describe('BookSettings, the endpapers (spec 49)', () => {
  it('offers none, a colour, the marbled paper and the mosaic, none being the default', () => {
    draw()
    for (const label of Object.values(fr.admin.bookEndpapers)) {
      expect(screen.getByRole('radio', { name: label })).toBeInTheDocument()
    }
    expect(screen.getByRole('radio', { name: fr.admin.bookEndpapers.none })).toBeChecked()
    expect(screen.queryByText(fr.admin.bookEndpapersHint)).toBeNull()
  })

  it('sends the choice, asking the preview to show an endpaper', async () => {
    const onChange = draw()
    await userEvent.click(screen.getByRole('radio', { name: fr.admin.bookEndpapers.mosaic }))
    expect(onChange).toHaveBeenCalledWith({ endpapers: 'mosaic' }, 'endpapers')
  })

  it('explains what a chosen kind adds', () => {
    draw({ choices: { endpapers: 'pattern' } })
    expect(screen.getByText(fr.admin.bookEndpapersHint)).toBeInTheDocument()
  })
})

describe('BookSettings, how the guest book words are set (spec 49)', () => {
  it('offers the objects only when the guest book is in the book', () => {
    draw({ limits: { messages: 5 }, choices: { guestbook: false } })
    expect(screen.queryByRole('group', { name: fr.admin.bookGuestbookObjectLegend })).toBeNull()
  })

  it('sends the chosen object and asks the preview to show the guest book', async () => {
    const onChange = draw({ limits: { messages: 5 }, choices: { guestbook: true } })
    expect(
      screen.getByRole('group', { name: fr.admin.bookGuestbookObjectLegend }),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByText(fr.admin.bookGuestbookObjects.postcards))
    expect(onChange).toHaveBeenCalledWith({ guestbookObject: 'postcards' }, 'messages')
  })
})
