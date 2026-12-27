import { describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { useConsoleEvent } from './useConsoleEvent'
import { ApiProvider } from '../../../lib/ApiProvider'
import { ApiError } from '../../../lib/http'
import { anEventDto, fakeApi } from '../../../testing/renderWithProviders'

describe('useConsoleEvent', () => {
  it('takes the console back once the event answers again', async () => {
    let served = false
    const api = fakeApi({
      getEvent: vi.fn(async () => {
        if (!served) throw new ApiError(404, 'event.notFound')
        return anEventDto()
      }),
    })
    const wrapper = ({ children }: { readonly children: ReactNode }) => (
      <ApiProvider api={api}>{children}</ApiProvider>
    )
    const { result } = renderHook(() => useConsoleEvent('camille-et-sacha'), { wrapper })
    await waitFor(() => expect(result.current.gone).toBe(true))

    served = true
    act(() => result.current.onReconnect())

    await waitFor(() => expect(result.current.gone).toBe(false))
  })
})
