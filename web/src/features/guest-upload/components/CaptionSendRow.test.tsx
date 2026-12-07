import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { fr } from '../../../lib/i18n/fr'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import { CaptionSendRow } from './CaptionSendRow'

describe('CaptionSendRow (UX pass 07/12, G10)', () => {
  it('writes the word "Envoyer" on the seal, and keeps the full sentence as its name', () => {
    renderWithProviders(
      <CaptionSendRow
        caption=""
        onCaptionChange={vi.fn()}
        placeholder="Un mot ?"
        label={fr.upload.sendCount(3)}
        count={3}
        disabled={false}
        loading={false}
        onSend={vi.fn()}
      />,
    )

    const seal = screen.getByRole('button', { name: fr.upload.sendCount(3) })
    expect(seal).toHaveTextContent(fr.upload.send)
  })
})
