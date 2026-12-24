import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useKeptFocus } from './useKeptFocus'

/**
 * jsdom leaves the focus on a control that is disabled, where a browser drops it on the body: the tests blur it
 * themselves before the save starts. Controls that go are dropped by jsdom as by a browser.
 */
interface Shown {
  readonly saving?: boolean
  readonly undoOff?: boolean
  readonly helpOff?: boolean
  readonly redoOff?: boolean
  /** Which drawing of the sheet is up: `null`, none. */
  readonly sheet?: number | null
  readonly remove?: boolean
  readonly toast?: boolean
  readonly dialog?: boolean
  /** A line the host writes in: never off, whatever is saved. */
  readonly field?: boolean
  /** « Modifier à nouveau »: a button that goes without anything being saved. */
  readonly closed?: boolean
}

function Editor({ saving = false, sheet = null, ...shown }: Shown) {
  const keep = useKeptFocus(saving)
  const [elsewhere] = useState('Ailleurs')
  return (
    <>
      <div data-book-editor>
        <div>
          <button disabled={shown.undoOff === true}>Annuler</button>
          <button disabled={shown.redoOff === true}>Rétablir</button>
          <button disabled={shown.helpOff === true}>Aide</button>
        </div>
        <button>{elsewhere}</button>
        <div>
          <button>Photo</button>
          {shown.closed === undefined ? null : shown.closed ? (
            <button key="closed" onClick={keep}>
              Rouvrir
            </button>
          ) : (
            <button key="open">Créer</button>
          )}
          {shown.field === true ? <textarea aria-label="Légende" /> : null}
          <div aria-roledescription="carousel" tabIndex={0} aria-label="Livre" />
        </div>
        <aside>
          <button>Style</button>
          {shown.dialog === true ? (
            <dialog open>
              <button>Confirmer</button>
            </dialog>
          ) : null}
          {sheet === null ? null : (
            <section key={sheet} data-book-sheet tabIndex={-1} aria-label="Feuille">
              <button>Fermer</button>
              {shown.remove === false ? null : <button>Retirer</button>}
            </section>
          )}
        </aside>
      </div>
      <svg tabIndex={0} aria-label="Courbe" />
      {shown.toast === true ? <button>Défaire</button> : null}
    </>
  )
}

const button = (name: string): HTMLElement => screen.getByRole('button', { name })
const onIt = (): string => {
  const at = document.activeElement
  if (at === null || at === document.body) return 'body'
  return at.getAttribute('aria-label') ?? at.textContent ?? ''
}
/** Enter on the control of that name: the gesture, the focus the browser drops, then the save. */
const press = (name: string): void => {
  act(() => button(name).focus())
  fireEvent.keyDown(document.activeElement!, { key: 'Enter' })
}
const drop = (): void => act(() => (document.activeElement as HTMLElement).blur())

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/** One save from start to end; `during` and `after` say what the editor draws while and once it saves. */
const save = (view: ReturnType<typeof render>, after: Shown, during: Shown = {}): void => {
  drop()
  view.rerender(<Editor {...during} saving />)
  view.rerender(<Editor {...after} />)
}

describe('useKeptFocus', () => {
  it('waits for the save to end, whatever changes on screen meanwhile', async () => {
    const view = render(<Editor />)
    press('Ailleurs')
    drop()
    view.rerender(<Editor saving />)

    await act(async () => view.rerender(<Editor saving toast />))

    expect(onIt()).toBe('body')
  })

  it('gives the focus back to the control used, once the save ends', () => {
    const view = render(<Editor />)
    press('Ailleurs')

    drop()
    view.rerender(<Editor saving />)
    const whileSaving = onIt()
    view.rerender(<Editor />)

    expect(whileSaving).toBe('body')
    expect(onIt()).toBe('Ailleurs')
  })

  it('never scrolls to where it puts the focus', () => {
    const view = render(<Editor />)
    press('Ailleurs')
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')

    save(view, {})

    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
  })

  it('leaves alone a focus it did not follow there, as on a drawing', async () => {
    const view = render(<Editor />)
    press('Ailleurs')
    view.rerender(<Editor saving />)

    act(() => screen.getByLabelText('Courbe').focus())
    await act(async () => view.rerender(<Editor toast />))

    expect(onIt()).toBe('Courbe')
  })

  it('leaves the focus where the host moved it meanwhile', () => {
    const view = render(<Editor />)
    press('Ailleurs')
    view.rerender(<Editor saving />)

    act(() => button('Photo').focus())
    view.rerender(<Editor />)

    expect(onIt()).toBe('Photo')
  })

  it('does nothing after a pointer: no ring, no phone keyboard', () => {
    const view = render(<Editor />)
    act(() => button('Ailleurs').focus())
    fireEvent.pointerDown(button('Ailleurs'))

    save(view, {})

    expect(onIt()).toBe('body')
  })

  it('does nothing without a save: a focus dropped on the body stays there', async () => {
    const view = render(<Editor />)
    // No key since the screen came up: nothing but a save may bring the focus anywhere.
    act(() => button('Ailleurs').focus())

    drop()
    await act(async () => view.rerender(<Editor toast />))

    expect(onIt()).toBe('body')
  })

  it('forgets the action at the next key', async () => {
    const view = render(<Editor />)
    press('Ailleurs')
    save(view, {})
    drop()

    fireEvent.keyDown(document.body, { key: 'Tab' })
    await act(async () => view.rerender(<Editor toast />))

    expect(onIt()).toBe('body')
  })

  it('hands undo with nothing left over to redo, and redo to undo', () => {
    const view = render(<Editor />)

    press('Annuler')
    save(view, { undoOff: true })
    const afterUndo = onIt()
    press('Rétablir')
    save(view, { redoOff: true, helpOff: true })

    expect(afterUndo).toBe('Rétablir')
    expect(onIt()).toBe('Annuler')
  })

  it('takes the next control for one turned off, else the one before', () => {
    const view = render(<Editor />)

    press('Annuler')
    save(view, { undoOff: true })
    const fromFirst = onIt()
    press('Aide')
    save(view, { helpOff: true })

    expect(fromFirst).toBe('Rétablir')
    expect(onIt()).toBe('Rétablir')
  })

  it('goes back to what asked for a dialog once it has shut, not beside where the dialog was', () => {
    const view = render(<Editor />)
    press('Annuler')
    view.rerender(<Editor dialog />)
    press('Confirmer')

    save(view, { undoOff: true }, { dialog: true })

    expect(onIt()).toBe('Rétablir')
  })

  it('goes to the sheet when the control used is gone from it', () => {
    const view = render(<Editor sheet={1} />)
    press('Retirer')

    save(view, { sheet: 1, remove: false })

    expect(onIt()).toBe('Feuille')
  })

  it('finds the same control in a sheet drawn again', () => {
    const view = render(<Editor sheet={1} />)
    press('Retirer')

    save(view, { sheet: 2 })

    expect(onIt()).toBe('Retirer')
    expect(document.activeElement?.closest('[data-book-sheet]')).not.toBeNull()
  })

  it('goes back to what opened a sheet that the action put down', () => {
    const view = render(<Editor sheet={1} />)
    act(() => button('Photo').focus())
    press('Retirer')

    save(view, {})

    expect(onIt()).toBe('Photo')
  })

  it('ends on the book when nothing held before is left', () => {
    const view = render(<Editor sheet={1} />)
    press('Retirer')

    save(view, {})

    expect(onIt()).toBe('Livre')
  })

  it('goes back to the control before a button of a toast, which closed on the press', () => {
    const view = render(<Editor toast />)
    act(() => button('Ailleurs').focus())
    press('Défaire')

    view.rerender(<Editor />)
    view.rerender(<Editor saving />)
    view.rerender(<Editor />)

    expect(onIt()).toBe('Ailleurs')
  })

  it('leaves a field the host has left, as with the Done of a phone keyboard', async () => {
    const view = render(<Editor field />)
    const field = screen.getByRole('textbox', { name: 'Légende' })
    act(() => field.focus())
    fireEvent.keyDown(field, { key: 'a' })

    // Done takes the focus off the field without a key or a pointer in the page, and what was typed is saved.
    save(view, { field: true }, { field: true })
    await act(async () => view.rerender(<Editor field toast />))

    expect(onIt()).toBe('body')
  })

  it('still finds a neighbour for a field the action took away', () => {
    const view = render(<Editor field />)
    act(() => screen.getByRole('textbox', { name: 'Légende' }).focus())
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' })

    save(view, {})

    expect(onIt()).not.toBe('body')
  })

  it('keeps the place of a host whose action saves nothing, once told of it', async () => {
    const view = render(<Editor closed />)
    press('Rouvrir')
    fireEvent.click(button('Rouvrir'))

    await act(async () => view.rerender(<Editor closed={false} />))

    expect(onIt()).toBe('Photo')
  })

  it('follows what goes after the save has ended, as a sheet waiting for its preview does', async () => {
    const view = render(<Editor sheet={1} />)
    act(() => button('Photo').focus())
    press('Retirer')
    save(view, { sheet: 1 })
    const atFirst = onIt()

    await act(async () => view.rerender(<Editor />))

    expect(atFirst).toBe('Retirer')
    expect(onIt()).toBe('Photo')
  })
})
