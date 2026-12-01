import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { LocaleProvider } from '../lib/i18n/LocaleProvider'
import { RemovalNotice, REMOVAL_UNDO_MS } from './RemovalNotice'

const show = (onExpire = vi.fn(), onAction = vi.fn()) => {
  render(
    <LocaleProvider initialLocale="fr">
      <RemovalNotice
        message="Retirée."
        actionLabel="Annuler"
        onAction={onAction}
        onExpire={onExpire}
      />
    </LocaleProvider>,
  )
  return { onExpire, onAction }
}

const tick = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })

describe('RemovalNotice', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('stays ten seconds, then asks its owner to take it away', () => {
    const { onExpire } = show()
    tick(REMOVAL_UNDO_MS - 1)
    expect(onExpire).not.toHaveBeenCalled()
    tick(2)
    expect(onExpire).toHaveBeenCalledOnce()
  })

  it('stops its clock while the pointer is over it and resumes with what was left', () => {
    const { onExpire } = show()
    tick(6_000)
    const notice = screen.getByRole('button', { name: 'Annuler' }).parentElement as HTMLElement
    fireEvent.pointerEnter(notice)
    tick(60_000)
    expect(onExpire).not.toHaveBeenCalled()
    fireEvent.pointerLeave(notice)
    tick(3_900)
    expect(onExpire).not.toHaveBeenCalled()
    tick(200)
    expect(onExpire).toHaveBeenCalledOnce()
  })

  it('stops its clock while focus is inside it', () => {
    const { onExpire } = show()
    const button = screen.getByRole('button', { name: 'Annuler' })
    act(() => button.focus())
    tick(60_000)
    expect(onExpire).not.toHaveBeenCalled()
    act(() => button.blur())
    tick(REMOVAL_UNDO_MS + 1)
    expect(onExpire).toHaveBeenCalledOnce()
  })

  it('hands the press to its owner', () => {
    const { onAction } = show()
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onAction).toHaveBeenCalledOnce()
  })
})
