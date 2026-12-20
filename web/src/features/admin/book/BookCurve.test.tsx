import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { BookPreviewCurveDto, BookPreviewHourFootDto } from '../../../lib/api/dto'
import { aBookPreview, aPreviewPage, aPreviewPhoto } from '../../../testing/renderWithProviders'
import { BookPageView } from './BookPageView'
import type { Sheet } from './bookSpreads'

const PALETTE = {
  ink: '#111111',
  paper: '#ffffff',
  accent: '#c9a56b',
  accentText: '#7a5a22',
  accentStrong: '#8f6a2a',
  soft: '#555555',
  bar: '#c9a56b',
  peak: '#7a5a22',
  hole: '#ffffff',
  overlap: '#222222',
} as const

const CURVE: BookPreviewCurveDto = {
  unit: 15,
  bars: [1, 4, 2],
  max: 4,
  peak: 1,
  ticks: [{ bar: 0, label: '19 h' }],
  title: 'La courbe de la soirée',
  subtitle: 'Photos reçues par quart d’heure, de 19 h 00 à 19 h 45',
  caption: 'Le pic : 19 h 15, 4 photos en un quart d’heure. Au total, 7 photos.',
  peakCount: '4 photos',
  peakTime: '19 h 15',
  label: 'Photos par quart d’heure, pic à 19 h 15 avec 4 photos',
  palette: PALETTE,
  shapes: [
    { k: 'rect', x: 10, y: 60, w: 5, h: 10, fill: 'bar', stroke: 'ink', sw: 0.6, rot: 1.2, r: 0.3 },
    { k: 'rect', x: 20, y: 50, w: 5, h: 20, fill: 'peak' },
    { k: 'rect', x: 30, y: 50, w: 5, h: 20, fill: null, stroke: 'ink', sw: 0.5 },
    { k: 'ellipse', cx: 60, cy: 40, rx: 8, ry: 2, stroke: 'accentStrong', sw: 1 },
    { k: 'line', x1: 10, y1: 70, x2: 90, y2: 70, stroke: 'ink', sw: 0.8 },
    {
      k: 'poly',
      points: [
        [10, 70],
        [20, 50],
        [30, 70],
      ],
      fill: 'bar',
      stroke: null,
      sw: 0,
      opacity: 0.6,
    },
    {
      k: 'poly',
      points: [
        [10, 70],
        [20, 50],
      ],
      fill: null,
      stroke: 'ink',
      sw: 1.1,
    },
    { k: 'ellipse', cx: 50, cy: 40, rx: 10, ry: 3, stroke: 'accentStrong', sw: 1.1, rot: -3 },
    {
      k: 'text',
      x: 10,
      y: 10,
      w: 80,
      h: 9,
      text: 'La courbe de la soirée',
      role: 'title',
      size: 26,
      min: 14,
      color: 'ink',
      align: 'left',
    },
    {
      k: 'text',
      x: 40,
      y: 30,
      w: 24,
      h: 3,
      text: '4 photos',
      role: 'title',
      size: 14,
      min: 11,
      color: 'accentText',
      align: 'center',
      noBreak: true,
      kicker: true,
    },
  ],
}

const sheetOf = (template: string, preview: ReturnType<typeof aBookPreview>): Sheet => {
  const index = preview.pages.findIndex((p) => p.template === template)
  return { kind: 'page', page: preview.pages[index]!, index, half: null, number: index + 1 }
}

describe('BookPageView, the curve of the evening', () => {
  it('draws every shape the server laid out, in the palette it sent, and says what it shows', () => {
    const preview = aBookPreview({ curve: CURVE, pages: [aPreviewPage('timeline')] })
    const { container } = render(
      <BookPageView preview={preview} sheet={sheetOf('timeline', preview)} quality="display" />,
    )
    const svg = screen.getByRole('img', { name: CURVE.label })
    expect(svg.querySelectorAll('rect')).toHaveLength(3)
    expect(svg.querySelectorAll('line')).toHaveLength(1)
    expect(svg.querySelectorAll('polyline')).toHaveLength(2)
    expect(svg.querySelectorAll('ellipse')).toHaveLength(2)
    const bars = svg.querySelectorAll('rect')
    expect(bars[1]).toHaveAttribute('fill', PALETTE.peak)
    expect(bars[0]).toHaveAttribute('transform', 'rotate(1.2 12.5 65)')
    expect(svg.querySelector('polyline')).toHaveAttribute('fill-opacity', '0.6')
    // the words are HTML, in their own colour, one line for a figure
    const peak = screen.getByText('4 photos')
    expect(peak).toHaveStyle({
      color: PALETTE.accentText,
      whiteSpace: 'nowrap',
      textAlign: 'center',
    })
    expect(screen.getByText('La courbe de la soirée')).toHaveStyle({ color: PALETTE.ink })
    expect(container.querySelectorAll('p')).toHaveLength(2)
  })

  it('draws nothing for a page of the plan that has no curve', () => {
    const preview = aBookPreview({ curve: null, pages: [aPreviewPage('timeline')] })
    const { container } = render(
      <BookPageView preview={preview} sheet={sheetOf('timeline', preview)} quality="display" />,
    )
    expect(container.querySelector('svg')).toBeNull()
  })
})

const SLOTS = [
  {
    x: 7,
    y: 7,
    w: 86,
    h: 70,
    contain: false,
    hero: true,
    caption: { room: 30, box: { x: 0, y: 0, w: 0, h: 26 }, credit: null },
  },
]

describe('BookPageView, the hour in the foot of a page', () => {
  const foot: BookPreviewHourFootDto = {
    text: '21:47',
    box: { x: 10, y: 95, w: 80, h: 2.8 },
    size: 9,
    color: '#555555',
    align: 'right',
    kicker: false,
  }

  it('prints the hour the server set, where and as it set it', () => {
    const preview = aBookPreview({
      pages: [aPreviewPage('single', [aPreviewPhoto('p1')], [], SLOTS, { hourFoot: foot })],
    })
    render(<BookPageView preview={preview} sheet={sheetOf('single', preview)} quality="display" />)
    expect(screen.getByText('21:47')).toHaveStyle({
      color: '#555555',
      textAlign: 'right',
      whiteSpace: 'nowrap',
    })
  })

  it('wears the kicker face when the style prints its small words that way', () => {
    const preview = aBookPreview({
      pages: [
        aPreviewPage('single', [aPreviewPhoto('p1')], [], SLOTS, {
          hourFoot: { ...foot, kicker: true },
        }),
      ],
    })
    render(<BookPageView preview={preview} sheet={sheetOf('single', preview)} quality="display" />)
    expect(screen.getByText('21:47').className).toMatch(/kicker/)
  })

  it('prints none when the page has none', () => {
    const preview = aBookPreview({
      pages: [aPreviewPage('single', [aPreviewPhoto('p1')], [], SLOTS)],
    })
    render(<BookPageView preview={preview} sheet={sheetOf('single', preview)} quality="display" />)
    expect(screen.queryByText('21:47')).toBeNull()
  })
})
