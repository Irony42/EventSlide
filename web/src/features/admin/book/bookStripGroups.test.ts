import { describe, expect, it } from 'vitest'
import { fr } from '../../../lib/i18n/fr'
import { aBookPreview, aPreviewPage } from '../../../testing/renderWithProviders'
import { sheetsOf, spreadsOf } from './bookSpreads'
import { stripGroups } from './bookStripGroups'

const page = (chapter: number | null) => aPreviewPage('single', [], [], [], { chapter })

/** Two chapters of the same name: they stay two groups. */
const preview = aBookPreview({
  chapters: ['I', 'II'].map((numeral, index) => ({
    index,
    numeral,
    hour: '18 h',
    title: 'La fête',
    subtitle: '',
    firstPage: 1,
    brief: [],
    printed: { title: true, subtitle: true },
    series: '',
    stickers: '',
  })),
  pages: [null, null, 0, null, 0, 1, 1, null].map(page),
})

describe('stripGroups', () => {
  it('gathers the spreads by chapter, between the opening and the end', () => {
    const spreads = spreadsOf(sheetsOf(preview))
    const groups = stripGroups(spreads, preview, fr)

    expect(groups.map((group) => group.name)).toEqual([
      fr.bookPage.stripStart,
      'La fête',
      'La fête',
      fr.bookPage.stripEnd,
    ])
    // Every spread is in one group, in order.
    expect(groups.map((group) => [group.from, group.to])).toEqual([
      [0, 2],
      [2, 4],
      [4, 5],
      [5, spreads.length],
    ])
  })
})
