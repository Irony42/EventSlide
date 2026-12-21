import { describe, expect, it, vi } from 'vitest'
import { SiteSnippetDialog } from './SiteSnippetDialog'
import { renderWithProviders } from '../../../testing/renderWithProviders'

const drawn = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }))

// jsdom has no canvas: the encoder is qrcode.react's, what is ours is what we ask of it.
vi.mock('qrcode.react', () => ({
  QRCodeCanvas: (props: Record<string, unknown>) => {
    drawn.props.push(props)
    return null
  },
}))

describe('SiteSnippetDialog', () => {
  it('asks for the PNG’s QR in black on white, 1024 px, level M, a four-module quiet zone', () => {
    renderWithProviders(
      <SiteSnippetDialog
        open
        onClose={() => undefined}
        eventName="Camille"
        slug="camille"
        joinUrl="https://photos.example/join/H7K2QM"
        joinCode="H7K2QM"
        language="fr"
      />,
    )

    const props = drawn.props.at(-1)
    expect(props).toMatchObject({
      value: 'https://photos.example/join/H7K2QM',
      size: 1024,
      fgColor: '#000000',
      bgColor: '#FFFFFF',
      level: 'M',
      marginSize: 4,
    })
  })
})
