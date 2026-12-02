import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RingTile } from './RingTile'

describe('RingTile as a button', () => {
  it('is a button named by its word, whose glyph is hidden', () => {
    const { container } = render(<RingTile icon="heart">Je viens</RingTile>)

    expect(screen.getByRole('button', { name: 'Je viens' })).toHaveAttribute('type', 'button')
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('says whether it is the chosen answer through aria-pressed, and only when asked to', () => {
    const { rerender } = render(
      <RingTile icon="heart" pressed>
        Je viens
      </RingTile>,
    )
    expect(screen.getByRole('button', { name: 'Je viens' })).toHaveAttribute('aria-pressed', 'true')

    rerender(
      <RingTile icon="heart" pressed={false}>
        Je viens
      </RingTile>,
    )
    expect(screen.getByRole('button', { name: 'Je viens' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )

    rerender(<RingTile icon="heart">Je viens</RingTile>)
    expect(screen.getByRole('button', { name: 'Je viens' })).not.toHaveAttribute('aria-pressed')
  })

  it('calls the handler when it is pressed', async () => {
    const onClick = vi.fn()
    render(
      <RingTile icon="close" onClick={onClick}>
        Je ne viens pas
      </RingTile>,
    )

    await userEvent.click(screen.getByRole('button', { name: 'Je ne viens pas' }))

    expect(onClick).toHaveBeenCalledOnce()
  })
})

describe('RingTile as a label over an input', () => {
  const upload = (onChange: (file: File | undefined) => void) => (
    <RingTile
      as="label"
      icon="camera"
      control={
        <input
          type="file"
          accept="image/*"
          onChange={(event) => onChange(event.target.files?.[0])}
        />
      }
    >
      Prendre une photo
    </RingTile>
  )

  it('leaves the control its own role and gives it the word as its name', () => {
    render(upload(() => {}))

    // The label wraps the input: its text names it, and no button is invented around it.
    expect(screen.getByLabelText('Prendre une photo')).toHaveAttribute('type', 'file')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('hands what the guest picks to the input it carries', async () => {
    const picked = vi.fn()
    render(upload(picked))
    const file = new File(['x'], 'confettis.jpg', { type: 'image/jpeg' })

    await userEvent.upload(screen.getByLabelText('Prendre une photo'), file)

    expect(picked).toHaveBeenCalledWith(file)
  })

  it('passes a click on the word to the input', async () => {
    const clicked = vi.fn()
    render(
      <RingTile as="label" icon="camera" control={<input type="checkbox" onClick={clicked} />}>
        Ajouter
      </RingTile>,
    )

    await userEvent.click(screen.getByText('Ajouter'))

    expect(clicked).toHaveBeenCalledOnce()
  })
})
