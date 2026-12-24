import type { ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider } from '../../../lib/ApiProvider'
import type { BookDraftEditDto, BookEdit } from '../../../lib/api/dto'
import { ApiError } from '../../../lib/http'
import { LocaleProvider } from '../../../lib/i18n/LocaleProvider'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import { aBookDraft, aBookDraftPreview, fakeApi } from '../../../testing/renderWithProviders'
import { useBookDraft } from './useBookDraft'

const text = (value: string): BookEdit => ({ op: 'setText', key: 'title', text: value })

/**
 * The editor's draft over a server that answers each operation with an undo of its own making: `undo of X` for `X`.
 * `failing` says what the server throws for an operation instead.
 */
const open = async () => {
  const failing = new Map<string, ApiError>()
  const sent: string[] = []
  let revision = 1
  const api = fakeApi({
    bookDraft: vi.fn(async () => ({ ...aBookDraft(), revision })),
    bookDraftPreview: vi.fn(async () => aBookDraftPreview()),
    editBookDraft: vi.fn(async (_slug, _at, edit): Promise<BookDraftEditDto> => {
      const name = (edit as { text: string }).text
      sent.push(name)
      const failure = failing.get(name)
      if (failure !== undefined) throw failure
      revision += 1
      return { ...aBookDraft(), revision, inverse: text(`undo of ${name}`) }
    }),
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <LocaleProvider>
      <ApiProvider api={api}>{children}</ApiProvider>
    </LocaleProvider>
  )
  const { result } = renderHook(() => useBookDraft('camille-et-sacha'), { wrapper })
  await waitFor(() => expect(result.current.phase).toBe('ready'))
  const go = async (move: 'undo' | 'redo') => {
    let ok = false
    await act(async () => {
      ok = (await result.current[move]()).ok
    })
    return ok
  }
  const apply = (name: string) =>
    act(async () => {
      await result.current.apply(text(name))
    })
  return { result, failing, sent, apply, undo: () => go('undo'), redo: () => go('redo') }
}

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})

describe('useBookDraft: the stacks of undo and redo', () => {
  it('sends back what the server made at each step, never the first operation again', async () => {
    const { sent, apply, undo, redo } = await open()
    await apply('A')
    await undo()
    await redo()
    await undo()
    expect(sent).toEqual(['A', 'undo of A', 'undo of undo of A', 'undo of undo of undo of A'])
  })

  it.each([
    ['the book cannot take', new ApiError(400, 'book.editInvalid')],
    ['too large to send', new ApiError(413, 'payload.tooLarge')],
  ])('drops an undo %s, so that the one under it can be reached', async (_name, failure) => {
    const { result, failing, sent, apply, undo } = await open()
    await apply('A')
    await apply('B')
    failing.set('undo of B', failure)

    expect(await undo()).toBe(false)
    expect(result.current.canUndo).toBe(true)
    expect(result.current.canRedo).toBe(false)
    expect(await undo()).toBe(true)
    expect(sent.at(-1)).toBe('undo of A')
    expect(result.current.canUndo).toBe(false)
  })

  it('drops a redo the book cannot take, so that the one under it can be reached', async () => {
    const { result, failing, sent, apply, undo, redo } = await open()
    await apply('A')
    await apply('B')
    await undo()
    await undo()
    failing.set('undo of undo of A', new ApiError(400, 'book.editInvalid'))

    expect(await redo()).toBe(false)
    expect(result.current.canRedo).toBe(true)
    expect(result.current.canUndo).toBe(false)
    expect(await redo()).toBe(true)
    expect(sent.at(-1)).toBe('undo of undo of B')
    expect(result.current.canRedo).toBe(false)
  })

  it.each([
    ['the network drops', ApiError.network()],
    ['the server asks to slow down', new ApiError(429, 'rateLimited')],
  ])('keeps the step to try it again when %s', async (_name, failure) => {
    const { result, failing, sent, apply, undo } = await open()
    await apply('A')
    failing.set('undo of A', failure)
    expect(await undo()).toBe(false)
    expect(result.current.canUndo).toBe(true)

    failing.clear()
    expect(await undo()).toBe(true)
    expect(sent.slice(-2)).toEqual(['undo of A', 'undo of A'])
    expect(result.current.canRedo).toBe(true)
  })
})

describe('useBookDraft: a typed text that is not saved', () => {
  const offline = new ApiError(503, 'network.offline')
  const typed = async (book: Awaited<ReturnType<typeof open>>, value: string) => {
    await act(async () => {
      book.result.current.type('text:title', text(value))
      book.result.current.flushTyping()
    })
  }

  it('says nothing of an older writing the host has typed over', async () => {
    const book = await open()
    book.failing.set('A', offline)

    await act(async () => {
      book.result.current.type('text:title', text('A'))
      book.result.current.flushTyping()
      book.result.current.type('text:title', text('AB'))
    })

    expect(book.result.current.unsaved).toBeNull()
    act(() => book.result.current.cancelTyping('text:title'))
  })

  it('follows the keys while it is in failure, and sends the last ones', async () => {
    const book = await open()
    book.failing.set('A', offline)
    await typed(book, 'A')

    act(() => book.result.current.type('text:title', text('AB')))

    expect(book.result.current.unsaved?.edits).toEqual([text('AB')])
    await act(async () => {
      book.result.current.flushTyping()
    })
    expect(book.result.current.unsaved).toBeNull()
  })

  it('forgets the text of a page that is gone', async () => {
    const book = await open()
    const page: BookEdit = { op: 'setTextPage', id: 'gone', title: 'A', text: 'B' }
    // The fake names an operation by its `text`.
    book.failing.set('B', offline)

    await act(async () => {
      book.result.current.type('textPage:gone', page)
      book.result.current.flushTyping()
    })

    expect(book.sent).toHaveLength(1)
    expect(book.result.current.unsaved).toBeNull()
  })

  const chapter: BookEdit = { op: 'setChapterText', chapter: 4, field: 'title', text: 'T' }
  const refusal = (reason: string) => new ApiError(400, 'book.editInvalid', { reason })
  const typedChapter = async (failure: ApiError) => {
    const book = await open()
    book.failing.set('T', failure)
    await act(async () => {
      book.result.current.type('chapter:4:title', chapter)
      book.result.current.flushTyping()
    })
    return book
  }

  it('gives up the title of a chapter that is gone, and says so', async () => {
    const book = await typedChapter(refusal('chapter'))

    expect(book.result.current.unsaved).toBeNull()
    expect(book.result.current.lost.count).toBe(1)
  })

  it('keeps a text the server refuses for what it says: the field is still there', async () => {
    const book = await typedChapter(refusal('text'))

    expect(book.result.current.unsaved?.edits).toEqual([chapter])
    expect(book.result.current.lost.count).toBe(0)
  })
})
