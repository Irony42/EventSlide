import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../lib/i18n/fr'
import { fakeApi } from '../../testing/renderWithProviders'
import { aPhotoFile, havingJoined, renderUpload } from './testing/guestUploadHarness'

/**
 * UX pass 07/12, G5: a file that is not a photo is refused at pick time, line by line, instead of
 * showing "Prête" with a broken picture and failing after "Envoyer". The server's magic-byte check
 * stays the authority; this is the courtesy in front of it.
 */
describe('picking files that are not photos', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  // A guest can pick "all files" in the system picker, whatever `accept` says.
  const pickAnything = (...files: File[]) =>
    userEvent.setup({ applyAccept: false }).upload(screen.getByTestId('photo-input'), files)

  it('names each refused file, queues only the real photo, and counts no failure', async () => {
    havingJoined()
    renderUpload(fakeApi())

    await pickAnything(
      new File(['hello'], 'note.txt', { type: 'text/plain' }),
      aPhotoFile('vrai.jpg'),
      new File(['not a picture at all\n'], 'faux.jpg', { type: 'image/jpeg' }),
    )

    expect(await screen.findByText(fr.upload.pickRefused('note.txt', true))).toBeVisible()
    expect(screen.getByText(fr.upload.pickRefused('faux.jpg', true))).toBeVisible()
    expect(screen.getAllByTestId(/^upload-item-/)).toHaveLength(1)
    expect(screen.queryByText(/échoué/)).toBeNull()
  })

  it('says a heavy photograph will take a moment to prepare, and keeps it', async () => {
    havingJoined({ maxUploadBytes: 10 })
    renderUpload(fakeApi())

    await pickAnything(
      new File([new Uint8Array([0xff, 0xd8, 0xff, ...new Array<number>(40).fill(0)])], 'gros.jpg', {
        type: 'image/jpeg',
      }),
    )

    expect(await screen.findByText(fr.upload.pickHeavy('gros.jpg'))).toBeVisible()
    expect(screen.getAllByTestId(/^upload-item-/)).toHaveLength(1)
  })
})
