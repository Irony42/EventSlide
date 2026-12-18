import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { fr } from '../../../../lib/i18n/fr'
import { BarList, Heatmap, LineChart, Meter, StackedColumns, StatTile } from './index'

/** The shared charts of the Statistics page, each on its own: what they draw and what they say. Ring 5. */

describe('BarList', () => {
  it('lists each row with its value and its share of the total, scaled to the largest row', () => {
    const { container } = render(
      <BarList
        rows={[
          { key: 'fr', label: 'Français', value: 75 },
          { key: 'en', label: 'Anglais', value: 25 },
        ]}
      />,
    )
    const rows = screen.getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]!).getByText(/^75\s%$/)).toBeVisible()
    expect(rows[1]!.getAttribute('title')).toMatch(/^Anglais : 25 \(25\s%\)$/)
    const fills = container.querySelectorAll<HTMLElement>('li > span:nth-child(2) > span')
    expect(fills[0]!.style.width).toBe('100%')
    expect(fills[1]!.style.width).toBe('33.3333%')
  })

  it('draws an empty bar and a 0 % share when nothing was counted', () => {
    render(<BarList rows={[{ key: 'a', label: 'A', value: 0 }]} />)
    expect(screen.getByRole('listitem').getAttribute('title')).toMatch(/^A : 0 \(0\s%\)$/)
  })

  it('can hide the share, and format the value itself', () => {
    render(
      <BarList
        hideShare
        formatValue={(v) => `${v} Mo`}
        rows={[{ key: 'a', label: 'A', value: 3 }]}
      />,
    )
    expect(screen.getByRole('listitem')).toHaveAttribute('title', 'A : 3 Mo')
    expect(screen.queryByText(/100\s%/)).toBeNull()
  })
})

describe('Meter', () => {
  it('is a meter with its bounds, and turns to the warning colour from 80 %', () => {
    const { rerender } = render(<Meter used={79} total={100} label="Disque" valueText="texte" />)
    const meter = screen.getByRole('meter', { name: 'Disque' })
    expect(meter).toHaveAttribute('aria-valuenow', '79')
    expect(meter).toHaveAttribute('aria-valuemax', '100')
    expect(meter).toHaveAttribute('aria-valuetext', 'texte')
    expect(meter.firstElementChild!.className).not.toMatch(/Warning/i)

    rerender(<Meter used={80} total={100} label="Disque" valueText="texte" />)
    expect(screen.getByRole('meter').firstElementChild!.className).toMatch(/Warning/i)
  })

  it('never fills past the ceiling, and is empty without one', () => {
    const { rerender } = render(<Meter used={150} total={100} label="Plein" valueText="texte" />)
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '100')
    expect(screen.getByRole('meter').firstElementChild).toHaveStyle({ width: '100.0%' })
    rerender(<Meter used={5} total={0} label="Plein" valueText="texte" />)
    expect(screen.getByRole('meter').firstElementChild).toHaveStyle({ width: '0.0%' })
  })
})

describe('LineChart', () => {
  const points = [
    { x: 1000, y: 10 },
    { x: 2000, y: 30 },
    { x: 3000, y: 20 },
  ]
  const props = {
    points,
    label: 'Mémoire sur 24 h',
    formatX: (x: number) => `t${x}`,
    formatY: (y: number) => `${y} Mo`,
  }

  it('is one image with a label, and a tooltip per point', () => {
    const { container } = render(<LineChart {...props} />)
    expect(screen.getByRole('img', { name: /^Mémoire sur 24 h/ })).toBeVisible()
    expect([...container.querySelectorAll('title')].map((node) => node.textContent)).toContain(
      't2000\n30 Mo',
    )
  })

  it('says its lowest, highest and last values in its label, for a reader who cannot see the curve', () => {
    render(<LineChart {...props} />)
    const name = screen.getByRole('img', { name: /^Mémoire sur 24 h/ }).getAttribute('aria-label')
    expect(name).toMatch(/minimum 10 Mo, maximum 30 Mo, dernière valeur 20 Mo$/)
  })

  it('labels the axis at its first, middle and last points, and draws gridlines with their values', () => {
    const { container } = render(<LineChart {...props} max={40} ticks={[0, 20, 40]} />)
    const texts = [...container.querySelectorAll('text')].map((node) => node.textContent)
    expect(texts).toEqual(
      expect.arrayContaining(['0 Mo', '20 Mo', '40 Mo', 't1000', 't2000', 't3000']),
    )
  })

  it('keeps its axis labels apart: a 15-minute span of three points has no middle label to collide with the last', () => {
    const minute = 60_000
    const quarter = [0, 14, 15].map((m) => ({ x: m * minute, y: m }))
    const { container } = render(
      <LineChart
        {...props}
        points={quarter}
        formatX={(x) => `ven. 01:${String(30 + x / minute).padStart(2, '0')}`}
      />,
    )
    const labels = [...container.querySelectorAll('text')]
      .map((node) => node.textContent ?? '')
      .filter((text) => text.startsWith('ven.'))
    // Left to right, each label starts after the previous one ends.
    const boxes = [...container.querySelectorAll('text')]
      .filter((node) => (node.textContent ?? '').startsWith('ven.'))
      .map((node) => {
        const at = Number(node.getAttribute('x'))
        const width = (node.textContent ?? '').length * 7
        const anchor = node.getAttribute('text-anchor')
        const from = anchor === 'end' ? at - width : anchor === 'middle' ? at - width / 2 : at
        return [from, from + width] as const
      })
    expect(labels).toContain('ven. 01:30')
    expect(labels).toContain('ven. 01:45')
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i]![0]).toBeGreaterThan(boxes[i - 1]![1])
    }
  })

  it('draws one label, a dot and a note for a single point, as right after a restart', () => {
    const { container } = render(<LineChart {...props} points={[{ x: 1000, y: 10 }]} />)
    const labels = [...container.querySelectorAll('text')].map((node) => node.textContent)
    expect(labels.filter((text) => text === 't1000')).toHaveLength(1)
    expect(container.querySelectorAll('circle')).toHaveLength(1)
    expect(screen.getByText(fr.siteStats.firstMeasures)).toBeVisible()
  })

  it('draws one label, and no note, for two points in the same minute', () => {
    const { container } = render(
      <LineChart
        {...props}
        points={[
          { x: 1000, y: 10 },
          { x: 1500, y: 20 },
        ]}
        formatX={() => 'ven. 02:00'}
      />,
    )
    const labels = [...container.querySelectorAll('text')].map((node) => node.textContent)
    expect(labels.filter((text) => text === 'ven. 02:00')).toHaveLength(1)
    expect(container.querySelectorAll('circle')).toHaveLength(0)
    expect(container.querySelector('polyline')).not.toBeNull()
    expect(screen.queryByText(fr.siteStats.firstMeasures)).toBeNull()
  })

  it('has no axis in its compact form, but keeps the tooltips', () => {
    const { container } = render(<LineChart {...props} compact />)
    expect(container.querySelectorAll('text')).toHaveLength(0)
    expect(container.querySelectorAll('title')).toHaveLength(3)
  })

  it('draws nothing but the frame for no point', () => {
    const { container } = render(<LineChart {...props} points={[]} />)
    expect(container.querySelector('polyline')).toBeNull()
  })

  it('draws a single point without dividing by zero', () => {
    const { container } = render(<LineChart {...props} points={[{ x: 5, y: 1 }]} />)
    expect(container.querySelector('polyline')!.getAttribute('points')).not.toMatch(/NaN|Infinity/)
  })
})

describe('StackedColumns', () => {
  it('names the series in the legend and lists them in each column’s tooltip', () => {
    const { container } = render(
      <StackedColumns
        label="Photos et clips par jour"
        formatValue={(v) => String(v)}
        series={[
          { key: 'photos', label: 'Photos', color: 'chart-1' },
          { key: 'clips', label: 'Clips', color: 'chart-2' },
        ]}
        columns={[
          { key: 'd1', label: 'lun. 1', values: [10, 2], axisLabel: '1' },
          { key: 'd2', label: 'mar. 2', values: [0, 0] },
        ]}
      />,
    )
    expect(screen.getByRole('img', { name: 'Photos et clips par jour' })).toBeVisible()
    expect(screen.getByText('Photos', { selector: 'li' })).toBeVisible()
    expect([...container.querySelectorAll('title')].map((node) => node.textContent)).toContain(
      'lun. 1\nPhotos : 10\nClips : 2',
    )
    expect(screen.getByText('1', { selector: 'text' })).toBeVisible()
  })
})

describe('Heatmap', () => {
  it('draws one cell per value with its tooltip, and explains the ramp', () => {
    const { container } = render(
      <Heatmap
        label="Photos par heure"
        rowLabels={['lun.', 'mar.']}
        columnLabels={['0 h', '', '2 h']}
        values={[
          [0, 5, 10],
          [1, 2, 3],
        ]}
        tooltip={(row, column, value) => `r${row} c${column} : ${value}`}
        lessLabel="moins"
        moreLabel="plus"
      />,
    )
    expect(screen.getByRole('img', { name: 'Photos par heure' })).toBeVisible()
    expect(container.querySelectorAll('[title]')).toHaveLength(6)
    expect(container.querySelector('[title="r0 c2 : 10"]')).not.toBeNull()
    expect(screen.getByText(/moins/)).toBeInTheDocument()
    // The maximum takes the darkest-to-lightest ramp's last step, the empty cell the first.
    expect(
      (container.querySelector('[title="r0 c2 : 10"]') as HTMLElement).style.background,
    ).toContain('--chart-seq-5')
    expect(
      (container.querySelector('[title="r0 c0 : 0"]') as HTMLElement).style.background,
    ).toContain('--chart-seq-0')
  })
})

describe('StatTile', () => {
  it('shows the label, the figure, the unit and the hint, with whatever is put under them', () => {
    render(
      <StatTile label="Disque" value="312 Go" unit="libres" hint="88 Go utilisés">
        <p>sous la tuile</p>
      </StatTile>,
    )
    expect(screen.getByText('Disque')).toBeVisible()
    expect(screen.getByText('libres')).toBeVisible()
    expect(screen.getByText('88 Go utilisés')).toBeVisible()
    expect(screen.getByText('sous la tuile')).toBeVisible()
  })

  it('leaves the unit and the hint out when it has none', () => {
    render(<StatTile label="Murs" value="2" />)
    expect(screen.getByText('Murs').parentElement!.children).toHaveLength(2)
  })
})
