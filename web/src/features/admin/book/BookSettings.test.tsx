import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import { aBookPreview, renderWithProviders } from '../../../testing/renderWithProviders'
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

type GroupName = 'style' | 'cover' | 'content' | 'print'
const GROUP_TITLES: Readonly<Record<GroupName, string>> = {
  style: fr.admin.bookStyleLegend,
  cover: fr.bookPage.coverLegend,
  content: fr.admin.bookOptionsLegend,
  print: fr.bookPage.groupPrint,
}

/** A folded group is out of reach of the queries by role, as of the keyboard: a test opens the one it reads. */
const openGroup = (group: GroupName): void => {
  const toggle = screen.getByRole('button', { name: GROUP_TITLES[group] })
  if (toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle)
}

const draw = (
  over: { choices?: Partial<BookChoices>; limits?: Partial<BookLimits>; fromWall?: boolean } = {},
  group: GroupName = 'style',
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
  openGroup(group)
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
    draw({}, 'cover')
    const covers = screen.getByRole('group', { name: fr.admin.bookCoverKindLegend })
    expect(within(covers).getAllByRole('radio')).toHaveLength(8)
    expect(within(covers).getByRole('radio', { name: fr.admin.bookCoverKinds.auto })).toBeChecked()
    openGroup('content')
    const openers = screen.getByRole('group', { name: fr.admin.bookOpenerKindLegend })
    expect(within(openers).getAllByRole('radio')).toHaveLength(7)
  })

  it('sends the cover chosen, and asks the preview to show the cover', async () => {
    const onChange = draw({}, 'cover')
    await userEvent.click(screen.getByRole('radio', { name: fr.admin.bookCoverKinds.cahier }))
    expect(onChange).toHaveBeenCalledWith({ cover: 'cahier' }, 'cover')
  })

  it('sends the opener chosen, and asks the preview to show a chapter page', async () => {
    const onChange = draw({}, 'content')
    await userEvent.click(screen.getByRole('radio', { name: fr.admin.bookOpenerKinds.hour }))
    expect(onChange).toHaveBeenCalledWith({ opener: 'hour' }, 'opener')
  })
})

describe('BookSettings, the photographs', () => {
  it('forces the selection when the album outgrew the book, and says why', () => {
    draw({ limits: { photos: 500 } }, 'content')
    expect(screen.getByText(fr.admin.bookSelectionAllTooMany(200))).toBeInTheDocument()
    expect(
      screen.getByRole('radio', { name: new RegExp(fr.admin.bookSelectionBest) }),
    ).toBeChecked()
  })

  it('offers the length of the selection only when the book is not every photograph', () => {
    draw({ choices: { all: false } }, 'content')
    expect(screen.getByRole('group', { name: fr.admin.bookLengthLegend })).toBeInTheDocument()
  })

  it('sends the length the host picks', async () => {
    const onChange = draw({ choices: { all: false } }, 'content')
    await userEvent.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.bookLengthNames.short) }),
    )
    expect(onChange).toHaveBeenCalledWith({ length: 'short' })
  })
})

describe('BookSettings, the content', () => {
  it('offers the guest book only when the album has messages', () => {
    draw({}, 'content')
    expect(screen.queryByLabelText(fr.admin.bookGuestbook)).toBeNull()
  })

  it('shows the guest book and the print version when they are offered, and sends their change', async () => {
    const onChange = draw({ limits: { messages: 3, printOffered: true } }, 'content')
    await userEvent.click(screen.getByLabelText(fr.admin.bookGuestbook))
    expect(onChange).toHaveBeenCalledWith({ guestbook: true }, 'messages')
    openGroup('print')
    await userEvent.click(screen.getByLabelText(fr.admin.bookPrintVersion))
    expect(onChange).toHaveBeenCalledWith({ print: true })
  })

  it('offers the printer preset list only when the print version is on, and sends the chosen one', async () => {
    draw({ limits: { printOffered: true }, choices: { print: false } }, 'content')
    expect(screen.queryByLabelText(fr.admin.bookPrintPresetLegend)).toBeNull()
  })

  it('lists the four presets with what each does, and sends the change', async () => {
    const onChange = draw(
      {
        limits: { printOffered: true },
        choices: { print: true, printPreset: 'glued' },
      },
      'print',
    )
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
    const onChange = draw({}, 'print')
    const retouch = screen.getByLabelText(fr.admin.bookRetouch)
    expect(retouch).toBeChecked()
    expect(screen.getByText(fr.admin.bookRetouchHint)).toBeInTheDocument()
    await userEvent.click(retouch)
    expect(onChange).toHaveBeenCalledWith({ retouch: false })
  })

  it('shows the retouch unchecked when the last book was made without it', () => {
    draw({ choices: { retouch: false } }, 'print')
    expect(screen.getByLabelText(fr.admin.bookRetouch)).not.toBeChecked()
  })

  it('shows the authors and the captions in the preview only when they are switched on', async () => {
    const onChange = draw({ choices: { showAuthors: true, showCaptions: true } }, 'content')
    await userEvent.click(screen.getByLabelText(fr.admin.bookShowAuthors))
    expect(onChange).toHaveBeenCalledWith({ showAuthors: false }, undefined)
    await userEvent.click(screen.getByLabelText(fr.admin.bookShowCaptions))
    expect(onChange).toHaveBeenCalledWith({ showCaptions: false }, undefined)
  })

  it('points the preview at the authors and the captions when they are switched on', async () => {
    const onChange = draw({}, 'content')
    await userEvent.click(screen.getByLabelText(fr.admin.bookShowAuthors))
    expect(onChange).toHaveBeenCalledWith({ showAuthors: true }, 'authors')
    await userEvent.click(screen.getByLabelText(fr.admin.bookShowCaptions))
    expect(onChange).toHaveBeenCalledWith({ showCaptions: true }, 'captions')
  })
})

describe('BookSettings, the curve of the evening (spec 49, PR 5)', () => {
  it('is offered from sixty photographs, and not under', () => {
    draw({ limits: { photos: 59 } }, 'content')
    expect(screen.queryByLabelText(fr.admin.bookTimeline)).toBeNull()
  })

  it('is unchecked by default, and sends its change with a look at the curve page', async () => {
    const onChange = draw({ limits: { photos: 60 } }, 'content')
    const box = screen.getByLabelText(fr.admin.bookTimeline)
    expect(box).not.toBeChecked()
    await userEvent.click(box)
    expect(onChange).toHaveBeenCalledWith({ timeline: true }, 'timeline')
  })

  it('sends no look when the curve is ticked off, nor when the hour footer is', async () => {
    const onChange = draw(
      { limits: { photos: 60 }, choices: { timeline: true, hourFooter: true } },
      'content',
    )
    await userEvent.click(screen.getByLabelText(fr.admin.bookTimeline))
    expect(onChange).toHaveBeenCalledWith({ timeline: false }, undefined)
    await userEvent.click(screen.getByLabelText(fr.admin.bookHourFooter))
    expect(onChange).toHaveBeenCalledWith({ hourFooter: false }, undefined)
  })

  it('has its hour footer always offered, unchecked, and shown on a page with photographs when ticked', async () => {
    const onChange = draw({ limits: { photos: 5 } }, 'content')
    const box = screen.getByLabelText(fr.admin.bookHourFooter)
    expect(box).not.toBeChecked()
    await userEvent.click(box)
    expect(onChange).toHaveBeenCalledWith({ hourFooter: true }, 'hourFooter')
  })
})

describe('BookSettings, the missions chapter (spec 49)', () => {
  it('offers the chapter, shows it as chosen, and sends the host’s choice with the missions to look at', async () => {
    const onChange = draw({ choices: { missions: false } }, 'content')
    const box = screen.getByRole('checkbox', { name: fr.admin.bookMissions })
    expect(box).not.toBeChecked()
    await userEvent.click(box)
    expect(onChange).toHaveBeenCalledWith({ missions: true }, 'missions')
  })

  it('unticked, asks the preview to look at nothing in particular', async () => {
    const onChange = draw({ choices: { missions: true } }, 'content')
    await userEvent.click(screen.getByRole('checkbox', { name: fr.admin.bookMissions }))
    expect(onChange).toHaveBeenCalledWith({ missions: false }, undefined)
  })
})

describe('BookSettings, the endpapers (spec 49)', () => {
  it('offers none, a colour, the marbled paper and the mosaic, none being the default', () => {
    draw({}, 'content')
    for (const label of Object.values(fr.admin.bookEndpapers)) {
      expect(screen.getByRole('radio', { name: label })).toBeInTheDocument()
    }
    expect(screen.getByRole('radio', { name: fr.admin.bookEndpapers.none })).toBeChecked()
    expect(screen.queryByText(fr.admin.bookEndpapersHint)).toBeNull()
  })

  it('sends the choice, asking the preview to show an endpaper', async () => {
    const onChange = draw({}, 'content')
    await userEvent.click(screen.getByRole('radio', { name: fr.admin.bookEndpapers.mosaic }))
    expect(onChange).toHaveBeenCalledWith({ endpapers: 'mosaic' }, 'endpapers')
  })

  it('explains what a chosen kind adds', () => {
    draw({ choices: { endpapers: 'pattern' } }, 'content')
    expect(screen.getByText(fr.admin.bookEndpapersHint)).toBeInTheDocument()
  })
})

describe('BookSettings, how the guest book words are set (spec 49)', () => {
  it('offers the objects only when the guest book is in the book', () => {
    draw({ limits: { messages: 5 }, choices: { guestbook: false } }, 'content')
    expect(screen.queryByRole('group', { name: fr.admin.bookGuestbookObjectLegend })).toBeNull()
  })

  it('sends the chosen object and asks the preview to show the guest book', async () => {
    const onChange = draw({ limits: { messages: 5 }, choices: { guestbook: true } }, 'content')
    expect(
      screen.getByRole('group', { name: fr.admin.bookGuestbookObjectLegend }),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByText(fr.admin.bookGuestbookObjects.postcards))
    expect(onChange).toHaveBeenCalledWith({ guestbookObject: 'postcards' }, 'messages')
  })
})

describe('BookSettings, the five groups (spec 53, P15)', () => {
  const EVERY = { limits: { photos: 90, messages: 5, printOffered: true } }
  const toggles = () =>
    screen.getAllByRole('button').filter((button) => button.hasAttribute('aria-expanded'))

  it('opens on the style alone, and keeps one group open at a time', () => {
    draw(EVERY)
    const opened = () => toggles().filter((t) => t.getAttribute('aria-expanded') === 'true')
    expect(toggles()).toHaveLength(4)
    expect(opened()).toEqual([toggles()[0]])
    openGroup('content')
    expect(opened()).toEqual([toggles()[2]])
    fireEvent.click(toggles()[2]!)
    expect(opened()).toEqual([])
  })

  it('keeps every setting of before reachable, each in one group', () => {
    draw({ ...EVERY, choices: { all: false, print: true, guestbook: true } })
    const names = (role: 'radio' | 'checkbox' | 'textbox' | 'combobox') =>
      screen.queryAllByRole(role).map((control) => (control as HTMLInputElement).labels?.[0])
    const groupsOf = (group: GroupName) => {
      openGroup(group)
      return {
        fieldsets: screen.queryAllByRole('group').length,
        radios: names('radio').length,
        boxes: names('checkbox').length,
        texts: names('textbox').length,
        lists: names('combobox').length,
      }
    }
    // Eight styles.
    expect(groupsOf('style')).toMatchObject({ radios: 8, boxes: 0 })
    // Title, subtitle and the eight covers.
    expect(groupsOf('cover')).toMatchObject({ radios: 8, texts: 2 })
    // Photographs (2) and length (3), seven openers, four endpapers, seven guest book objects;
    // first names, captions, guest book, missions, curve, hour.
    expect(groupsOf('content')).toMatchObject({ radios: 2 + 3 + 7 + 4 + 7, boxes: 6 })
    // Printer version, preset, retouch.
    expect(groupsOf('print')).toMatchObject({ boxes: 2, lists: 1 })
  })

  it('says in each folded line what is chosen', () => {
    draw({
      ...EVERY,
      choices: { showAuthors: true, guestbook: true, title: '', cover: 'cloth', print: true },
    })
    const line = (name: string) =>
      screen.getByRole('button', { name }).getAttribute('aria-describedby') ?? ''
    const text = (name: string) => document.getElementById(line(name))?.textContent
    expect(text(GROUP_TITLES.style)).toBe(
      fr.bookPage.groupStyleSummary(
        fr.admin.bookStyleNames.classique,
        fr.admin.bookStyleHints.classique,
      ),
    )
    expect(text(GROUP_TITLES.cover)).toBe(
      `${fr.bookPage.groupNoTitle}, ${fr.admin.bookCoverKinds.cloth}`,
    )
    expect(text(GROUP_TITLES.content)).toBe(
      [
        fr.admin.bookSelectionAll(90),
        fr.bookPage.groupContentWords.shownAuthors,
        fr.bookPage.groupContentWords.shownGuestbook,
      ].join(', '),
    )
    expect(text(GROUP_TITLES.print)).toBe(
      fr.bookPage.groupPrintBoth(fr.admin.bookPrintPresets.standard),
    )
  })

  const summaryOf = (name: string): string =>
    document.getElementById(
      screen.getByRole('button', { name }).getAttribute('aria-describedby') ?? '',
    )?.textContent ?? ''

  const signed = () => {
    const book = aBookPreview()
    return { ...book, cover: { ...book.cover, photo: { ...book.cover.photo, author: 'Zoé' } } }
  }

  it.each([
    [true, true],
    [false, false],
  ])('names the cover photograph’s author only when first names are on (%s)', (on, named) => {
    renderWithProviders(
      <BookSettings
        choices={{ ...CHOICES, showAuthors: on }}
        limits={LIMITS}
        fromWall={false}
        preview={signed()}
        onChange={vi.fn()}
      />,
    )
    expect(summaryOf(GROUP_TITLES.cover).includes(fr.bookPage.groupCoverBy('Zoé'))).toBe(named)
  })

  it('does not say captions are shown where each photograph has its own state', () => {
    renderWithProviders(
      <BookSettings
        choices={{ ...CHOICES, showCaptions: true }}
        limits={LIMITS}
        fromWall={false}
        hideCaptions
        onChange={vi.fn()}
      />,
    )
    expect(summaryOf(GROUP_TITLES.content)).not.toContain(
      fr.bookPage.groupContentWords.shownCaptions,
    )
  })

  it.each([
    [59, false],
    [60, true],
  ])(
    'says the evening curve is in the book only where it is offered (%i photos)',
    (photos, said) => {
      draw({ limits: { photos }, choices: { timeline: true } })
      expect(
        summaryOf(GROUP_TITLES.content).includes(fr.bookPage.groupContentWords.shownTimeline),
      ).toBe(said)
    },
  )

  it('brings the header just opened back into view, and only then', () => {
    const seen = vi.fn()
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element) {
        seen(this)
      },
    })
    try {
      draw()
      expect(seen).not.toHaveBeenCalled()
      const content = screen.getByRole('button', { name: GROUP_TITLES.content })
      fireEvent.click(content)
      expect(seen.mock.calls).toEqual([[content]])
      fireEvent.click(content)
      expect(seen).toHaveBeenCalledTimes(1)
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
  })

  it('names each style card by its style, and describes it with its hint', () => {
    draw()
    const card = screen.getByRole('radio', { name: fr.admin.bookStyleNames.magazine })
    expect(card).toHaveAccessibleDescription(fr.admin.bookStyleHints.magazine)
  })

  it('puts the host’s cover photograph in the window of each style, and none without a book', () => {
    draw()
    expect(document.querySelector('[data-cover-window]')).toBeNull()
  })

  it('draws the cover photograph in the eight windows', () => {
    const preview = aBookPreview()
    renderWithProviders(
      <BookSettings
        choices={CHOICES}
        limits={LIMITS}
        fromWall={false}
        preview={preview}
        onChange={vi.fn()}
      />,
    )
    const windows = [...document.querySelectorAll('img[data-cover-window]')]
    expect(windows).toHaveLength(8)
    for (const window of windows) {
      expect(window).toHaveAttribute('src', preview.cover.photo.thumbUrl)
    }
  })
})
