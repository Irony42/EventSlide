import { describe, expect, it } from 'vitest'
import { aPreviewPage, aPreviewPhoto } from '../../../testing/renderWithProviders'
import { isBig, layoutsOfPage, resizable, resizedLayout } from './bookEditorModel'

const page = (template: string) => aPreviewPage(template, [aPreviewPhoto('a')])

/** Spec 53, P12 and P16: the sheet offers only what the server accepts (`setTemplate`, `bookEditPlan.ts`). */
describe('the layouts a page really wears', () => {
  it('offers the whole page to the edge only in a style that has it', () => {
    expect(layoutsOfPage(page('single'), 'none', true)).toEqual(['bleedPage', 'single'])
    expect(layoutsOfPage(page('single'), 'none', false)).toEqual(['full', 'single'])
  })

  it.each(['missionOpen', 'missionSheet', 'chapter'])(
    'offers none on a %s page, nor any enlarging',
    (template) => {
      expect(layoutsOfPage(page(template), 'none', true)).toEqual([])
      expect(resizable(template, false)).toBe(false)
      expect(resizable(template, true)).toBe(false)
    },
  )

  it('never offers the whole page on a double page, which only falls back to one page', () => {
    expect(layoutsOfPage(page('wide'), 'none', true)).toEqual([])
    expect(layoutsOfPage(page('wide'), 'none', false)).toEqual(['full', 'single'])
    expect(resizable('wide', true)).toBe(false)
    expect(isBig('wide', false)).toBe(true)
    expect(resizedLayout('wide', false)).toBe('single')
  })
})
