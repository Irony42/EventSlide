import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import { createRoot } from 'react-dom/client'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useWallKeyboard } from './useWallKeyboard'

/**
 * The one input surface the wall has.
 *
 * The projector runs untouched for eight hours; the person who does touch it is a host
 * who wants to hold a photo while a speech happens, or skip past one, without opening
 * the admin console on another machine. Each binding below is that host's only way to
 * do the thing it names, so each gets its own test.
 *
 * The probe renders what the wall was asked to do, so every assertion is about the
 * hook's output rather than about a spy.
 */
function Probe({
  withPanel = false,
  withRemoval = false,
}: {
  readonly withPanel?: boolean
  readonly withRemoval?: boolean
}) {
  const [done, setDone] = useState<readonly string[]>([])
  const record = (action: string) => setDone((previous) => [...previous, action])

  useWallKeyboard({
    onTogglePause: () => record('pause'),
    onStep: (step) => record(`pas ${step}`),
    onToggleFullscreen: () => record('plein écran'),
    onCycleLayout: () => record('disposition'),
    onToggleHelp: () => record('aide'),
    onDismiss: () => record('fermer'),
    onToggleQr: () => record('qr'),
    ...(withPanel ? { onOpenPanel: () => record('réglages') } : {}),
    onActivateSound: () => record('son'),
    ...(withRemoval
      ? { onRemoveCurrent: () => record('retrait'), onUndoRemoval: () => record('annulation') }
      : {}),
  })

  return (
    <div>
      <p>demandé {done.length === 0 ? 'rien' : done.join(', ')}</p>
      <button type="button">Masquer le rappel du code</button>
      <div contentEditable tabIndex={0} aria-label="Légende" suppressContentEditableWarning />
    </div>
  )
}

const asked = (): HTMLElement => screen.getByText(/^demandé /)

describe('useWallKeyboard', () => {
  it('maps X and Z to the removal and its undo when the wall gave them', async () => {
    render(<Probe withRemoval />)
    await userEvent.keyboard('xZ')
    expect(asked()).toHaveTextContent('demandé retrait, annulation')
  })

  it('ignores a repeat of X and Z: a held key removes one photo, not the next ones', async () => {
    render(<Probe withRemoval />)
    await userEvent.keyboard('{x>2/}')
    expect(asked()).toHaveTextContent('demandé retrait')
    expect(asked().textContent).not.toMatch(/retrait, retrait/)
  })

  it('leaves X and Z alone when the wall gave no removal (not the owner)', async () => {
    render(<Probe />)
    await userEvent.keyboard('xz')
    expect(asked()).toHaveTextContent('demandé rien')
  })

  it.each([
    { key: ' ', name: 'the space bar', action: 'pause' },
    { key: '{ArrowRight}', name: 'the right arrow', action: 'pas 1' },
    { key: '{ArrowDown}', name: 'the down arrow', action: 'pas 1' },
    { key: '{ArrowLeft}', name: 'the left arrow', action: 'pas -1' },
    { key: '{ArrowUp}', name: 'the up arrow', action: 'pas -1' },
    { key: '?', name: 'the question mark', action: 'aide' },
    { key: '{Escape}', name: 'Escape', action: 'fermer' },
    { key: 'f', name: 'F', action: 'plein écran' },
    { key: 'F', name: 'shifted F', action: 'plein écran' },
    { key: 'l', name: 'L', action: 'disposition' },
    { key: 'L', name: 'shifted L', action: 'disposition' },
    { key: 'q', name: 'Q', action: 'qr' },
    { key: 'Q', name: 'shifted Q', action: 'qr' },
    { key: 's', name: 'S', action: 'son' },
    { key: 'S', name: 'shifted S', action: 'son' },
  ])('answers $name with $action', async ({ key, action }) => {
    render(<Probe />)

    await userEvent.keyboard(key)

    expect(asked()).toHaveTextContent(`demandé ${action}`)
  })

  it('opens the panel with R only when the wall was given one, and ignores R otherwise', async () => {
    const { unmount } = render(<Probe withPanel />)
    await userEvent.keyboard('r')
    expect(asked()).toHaveTextContent('demandé réglages')
    unmount()

    render(<Probe />)
    await userEvent.keyboard('r')
    expect(asked()).toHaveTextContent('demandé rien')
  })

  it('leaves a browser or system shortcut to the browser', async () => {
    render(<Probe />)

    await userEvent.keyboard('{Control>}{ArrowRight}{/Control}')

    // Ctrl+Right jumps a word, Alt+Left goes back, Cmd+F opens find. Skipping the
    // photo as well would make the projector's browser unusable for the host.
    expect(asked()).toHaveTextContent('demandé rien')
  })

  it('leaves the keys alone while a control the host is using has focus', async () => {
    render(<Probe />)
    screen.getByRole('button', { name: 'Masquer le rappel du code' }).focus()

    await userEvent.keyboard(' ')

    // Space activates the focused button — the shortcuts panel's close button, or the
    // join card's. Pausing the slideshow as well would make one keypress do two things.
    expect(asked()).toHaveTextContent('demandé rien')
  })

  it('leaves the keys alone while text is being edited', async () => {
    render(<Probe />)
    const editable = screen.getByLabelText('Légende')
    // jsdom implements no editing host, so `isContentEditable` is `false` there whatever
    // the attribute says. Standing in for it keeps this about the product's rule rather
    // than about jsdom's gap — the same category as the `EventSource` and `<dialog>`
    // shims in `web/src/testing/`.
    Object.defineProperty(editable, 'isContentEditable', { configurable: true, value: true })
    editable.focus()

    await userEvent.keyboard('{ArrowLeft}')

    // An arrow inside editable text moves the caret. Stepping the wall as well would
    // make one keypress do two unrelated things.
    expect(asked()).toHaveTextContent('demandé rien')
  })

  it('ignores a key it has no binding for', async () => {
    render(<Probe />)

    await userEvent.keyboard('x')

    expect(asked()).toHaveTextContent('demandé rien')
  })

  it('stops listening once the wall is gone', async () => {
    const { unmount } = render(<Probe />)

    unmount()
    await userEvent.keyboard(' ')

    // A window listener left behind by a page that has been navigated away from is how
    // an eight-hour session accumulates work it never gives back.
    expect(screen.queryByText(/^demandé /)).toBeNull()
  })
  it('answers a key pressed the moment a commit draws what the key acts on', async () => {
    // The wall's `Q` does nothing until the invitation is there (`cardEnabled`), and the handler
    // that knows so was handed over in a passive effect: a key arriving between the commit that
    // drew the invitation and that effect (a loaded phone-sized WebKit on CI, 36 ms in the trace of
    // wall-portrait-fit.spec.ts:137) ran the previous handler and was swallowed. Reproduced here
    // with no act(): the observer runs right after the commit and before React's passive flush.
    const react = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined }
    const before = react.IS_REACT_ACT_ENVIRONMENT
    react.IS_REACT_ACT_ENVIRONMENT = false
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const presses: string[] = []
    function Wall({ invited }: { readonly invited: boolean }) {
      useWallKeyboard({
        onTogglePause: () => undefined,
        onStep: () => undefined,
        onToggleFullscreen: () => undefined,
        onCycleLayout: () => undefined,
        onToggleHelp: () => undefined,
        onDismiss: () => undefined,
        onToggleQr: () => {
          if (invited) presses.push('qr')
        },
      })
      return invited ? <section data-testid="invite" /> : <p>empty</p>
    }
    try {
      root.render(<Wall invited={false} />)
      // Committed: React runs what that commit left pending before it renders the next one.
      await vi.waitFor(() => expect(host.textContent).toBe('empty'))
      const pressed = new Promise<void>((resolve) => {
        const observer = new MutationObserver(() => {
          if (host.querySelector('[data-testid="invite"]') === null) return
          observer.disconnect()
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q' }))
          resolve()
        })
        observer.observe(host, { childList: true, subtree: true })
      })
      root.render(<Wall invited />)
      await pressed
      expect(presses).toEqual(['qr'])
    } finally {
      root.unmount()
      host.remove()
      react.IS_REACT_ACT_ENVIRONMENT = before
    }
  })
})
