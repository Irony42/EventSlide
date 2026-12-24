import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { BookPreviewPageDto } from '../../../lib/api/dto'
import { ChapterOpening } from './BookOpening'
import { keepPunctuationWithWord } from './bookPunctuation'

const box = { x: 9, y: 8, w: 82, h: 44 }
const opening = (credit: string | null): NonNullable<BookPreviewPageDto['opening']> => ({
  layout: { numeral: null, title: box, metaEnd: 78, credit: box, italic: 'body' },
  meta: ['de 17 h 01 à 18 h 57', 'Domaine', '22 photos'],
  credit,
})
const draw = (credit: string | null, title = 'Vin !') =>
  render(<ChapterOpening opening={opening(credit)} numeral="II" title={title} glass={false} />)

describe('the large chapter opening in the preview (spec 53, P18)', () => {
  it('sets the title, the hours a line each and the credit, at the sizes of the PDF', () => {
    const { container } = draw('Photo de Zoë, 17 h 04')
    const [title, meta, credit] = [...container.querySelectorAll('p')]
    expect(title!.textContent).toBe(keepPunctuationWithWord('Vin !'))
    expect([title!, meta!, credit!].map((p) => p.style.getPropertyValue('--fs'))).toEqual([
      '77',
      '20',
      '14',
    ])
    expect([title!, meta!, credit!].map((p) => p.dataset['fitMin'])).toEqual(['30', '13', '10'])
    expect([...meta!.querySelectorAll('span')].map((s) => s.textContent)).toEqual([
      'de 17 h 01 à 18 h 57',
      'Domaine',
      '22 photos',
    ])
    expect(credit!.textContent).toBe('Photo de Zoë, 17 h 04')
  })

  it('writes no foot when the facing photograph keeps its name', () => {
    expect(draw(null).container.querySelectorAll('p')).toHaveLength(2)
  })
})
