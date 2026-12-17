import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { fr } from '../../lib/i18n/fr'
import { fakeApi } from '../../testing/renderWithProviders'
import { onABoxWith } from '../../testing/signupBox'
import { havingJoined, readAnswered, renderUpload } from './testing/guestUploadHarness'

describe('GuestUploadPage, the "Create your wall" line', () => {
  beforeEach(() => {
    havingJoined()
  })

  it('never carries it: a thumb there is busy sending a photograph', async () => {
    const api = onABoxWith(fakeApi({ myPhotos: vi.fn(async () => ({ items: [] })) }), 'open')
    renderUpload(api)
    await readAnswered(api)
    await vi.waitFor(() => expect(api.about).toHaveBeenCalled())

    expect(screen.queryByText(fr.signupInvite.line)).toBeNull()
    expect(screen.queryByText(fr.signupInvite.lineInvitation)).toBeNull()
    expect(document.querySelector('a[href*="/signup"]')).toBeNull()
  })
})
