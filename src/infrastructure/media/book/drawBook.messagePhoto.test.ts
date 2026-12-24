import { describe, expect, it } from 'vitest'
import type { BookRenderInput } from '../../../application/ports/bookRenderer'
import { makeMessage } from '../../../domain/book/testing/bookFixtures'
import { createPdfBookRenderer } from '../pdfBookRenderer'
import { album, renderInputOf } from './testing/renderFixtures'

/** Spec 53, P7: the renderer pulls the guest's photograph, which no slot of the page names. */

const imagesOf = async (input: BookRenderInput): Promise<{ drawn: number; pulled: string[] }> => {
  const pulled: string[] = []
  const chunks: Uint8Array[] = []
  const watched: BookRenderInput = {
    ...input,
    photo: (id, source) => {
      pulled.push(id)
      return input.photo(id, source)
    },
  }
  for await (const chunk of createPdfBookRenderer({ compress: false }).render(watched)) {
    chunks.push(chunk.bytes)
  }
  const pdf = Buffer.concat(chunks).toString('latin1')
  return { drawn: (pdf.match(/\/I\d+ Do/g) ?? []).length, pulled }
}

describe('the photograph under a message alone on its page', () => {
  it('is drawn in the book', async () => {
    const message = makeMessage({ n: 1, length: 7 })
    const photos = album(6)
    const input = await renderInputOf({
      photos,
      messages: [message],
      options: { style: 'classique', includeGuestbook: true },
    })
    const guest = photos[2]!
    const withPhoto: BookRenderInput = {
      ...input,
      pageTexts: async (page) => ({
        ...(await input.pageTexts(page)),
        ...(page.template === 'messages'
          ? {
              messagePhoto: {
                photoId: guest.id,
                width: guest.width,
                height: guest.height,
                caption: 'Une photo de Zoë, 21 h 47',
              },
            }
          : {}),
      }),
    }

    const without = await imagesOf(input)
    const shown = await imagesOf(withPhoto)

    expect(shown.drawn).toBe(without.drawn + 1)
    expect(shown.pulled.length).toBeGreaterThan(without.pulled.length)
  }, 60_000)
})
