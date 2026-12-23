import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { AlbumBookDto, BookDraftDto, BookProofDto } from '../../../lib/api/dto'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import {
  aBookDraft,
  aBookDraftPreview,
  aNoBook,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { BookEditor } from './BookEditor'

const e = fr.bookEditor

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})

const open = (proof: Partial<BookProofDto>) => {
  const draft: BookDraftDto = aBookDraft({
    proof: { block: [], check: [], acked: [], ok: [], info: [], ...proof },
  })
  const book: AlbumBookDto = {
    ...aNoBook(),
    draft: { revision: draft.revision, updatedAt: '2026-12-19T10:00:00.000Z' },
  }
  renderWithProviders(<BookEditor slug="camille" book={book} reloadBook={vi.fn()} />, {
    api: fakeApi({
      bookDraft: vi.fn(async () => draft),
      bookDraftPreview: vi.fn(async () => aBookDraftPreview()),
    }),
  })
  return userEvent.setup()
}

const point = (key: string) => ({ key, kind: 'captionNoBox', photoIds: ['p1'] })

describe('BookEditor, the points to check beside « Créer le livre »', () => {
  it('counts the red and the yellow ones, and opens their list', async () => {
    const user = open({
      block: [{ key: 'dpiBlock:p2', kind: 'dpiBlock', photoIds: ['p2'], dpi: 70 }],
      check: [point('a')],
      acked: [point('b')],
    })
    await user.click(await screen.findByRole('button', { name: e.checkChip(2) }))
    expect(screen.getByRole('heading', { name: e.proofTitle })).toBeVisible()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('heading', { name: e.proofTitle })).toBeNull()
  })

  it('is not there when nothing is left to look at', async () => {
    open({ acked: [point('b')] })
    await screen.findByRole('button', { name: e.validate })
    expect(screen.queryByRole('button', { name: /à vérifier$/ })).toBeNull()
  })

  it('closes the window on the list when the host asks to see them', async () => {
    const user = open({ check: [point('a')] })
    await screen.findByRole('group', { name: fr.bookPage.previewLabel })
    const create = await screen.findByRole('button', { name: e.validate })
    await vi.waitFor(() => expect(create).toBeEnabled())
    await user.click(create)
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: e.factCheckSee }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { name: e.proofTitle })).toBeVisible()
  })
})
