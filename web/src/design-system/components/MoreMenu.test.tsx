import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MoreMenu, type MoreMenuItem } from './MoreMenu'

const items = (over: Partial<Record<'a' | 'b' | 'c', Partial<MoreMenuItem>>> = {}) => [
  { label: 'Modifier', onSelect: vi.fn(), ...over.a },
  { label: 'Changer le lien', onSelect: vi.fn(), ...over.b },
  { label: 'Supprimer', onSelect: vi.fn(), ...over.c },
]

const toggle = () => screen.getByRole('button', { name: 'Autres actions' })
const item = (name: string) => screen.getByRole('button', { name })
const shut = () =>
  expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument()

const open = async (list = items()) => {
  const user = userEvent.setup()
  render(
    <>
      <MoreMenu label="Autres actions" items={list} />
      <button type="button">Ailleurs</button>
    </>,
  )
  return { user, list }
}

describe('MoreMenu', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('is one named button, its actions out of the way until it is pressed', async () => {
    const { user } = await open()

    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    shut()

    await user.click(toggle())
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    expect(item('Modifier')).toBeInTheDocument()
  })

  it('writes its name on the button when asked to', () => {
    render(<MoreMenu label="Plus" showLabel items={items()} />)

    expect(screen.getByRole('button', { name: 'Plus' })).toHaveTextContent('Plus')
  })

  it('runs the chosen action once, closes, and leaves the focus on its button', async () => {
    const { user, list } = await open()

    await user.click(toggle())
    await user.click(item('Changer le lien'))

    expect(list[1]?.onSelect).toHaveBeenCalledTimes(1)
    expect(list[0]?.onSelect).not.toHaveBeenCalled()
    expect(toggle()).toHaveFocus()
    shut()
  })

  it('closes on Escape and gives the focus back to its button', async () => {
    const { user } = await open()

    await user.click(toggle())
    await user.tab()
    await user.keyboard('{Escape}')

    shut()
    expect(toggle()).toHaveFocus()
  })

  it('closes on a press outside it', async () => {
    const { user } = await open()

    await user.click(toggle())
    fireEvent.pointerDown(document.body)

    shut()
  })

  it('closes when Tab leaves the page, with nothing after it to take the focus', async () => {
    const user = userEvent.setup()
    render(<MoreMenu label="Plus" showLabel items={[{ label: 'A', onSelect: vi.fn() }]} />)
    await user.click(screen.getByRole('button', { name: 'Plus' }))

    await user.tab()
    await user.tab()

    expect(screen.getByRole('button', { name: 'Plus' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('stays open on such a press after Tab too', async () => {
    const user = userEvent.setup()
    render(<MoreMenu label="Plus" showLabel items={[{ label: 'A', onSelect: vi.fn() }]} />)
    await user.click(screen.getByRole('button', { name: 'Plus' }))
    await user.tab()

    const action = screen.getByRole('button', { name: 'A' })
    fireEvent.pointerDown(action)
    fireEvent.blur(action, { relatedTarget: null })

    expect(action).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Plus' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('closes when the focus is taken elsewhere', async () => {
    const { user } = await open()

    await user.click(toggle())
    screen.getByRole('button', { name: 'Ailleurs' }).focus()

    await vi.waitFor(shut)
  })

  it('stays open when a browser gives a pressed button no focus', async () => {
    // Safari does not focus a clicked button: the focus is lost to nothing just before the click lands.
    const { user } = await open()

    await user.click(toggle())
    act(() => toggle().blur())

    expect(item('Modifier')).toBeInTheDocument()
  })

  it('walks its actions with the arrows, Home and End, over a disabled one', async () => {
    const { user } = await open(items({ b: { disabled: true } }))

    toggle().focus()
    await user.keyboard('{ArrowDown}')
    expect(item('Modifier')).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(item('Supprimer')).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(item('Modifier')).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(item('Supprimer')).toHaveFocus()
    await user.keyboard('{Home}')
    expect(item('Modifier')).toHaveFocus()
    await user.keyboard('{End}')
    expect(item('Supprimer')).toHaveFocus()
  })

  it('opens on the last action with the up arrow', async () => {
    const { user } = await open()

    toggle().focus()
    await user.keyboard('{ArrowUp}')

    expect(item('Supprimer')).toHaveFocus()
  })

  /** A window of 400 px, a list of 100 px, and a button whose bottom edge the test chooses. */
  const layOut = () => {
    let bottom = 0
    vi.stubGlobal('innerHeight', 400)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.tagName === 'UL'
        ? new DOMRect(0, 0, 160, 100)
        : new DOMRect(200, bottom - 40, 40, 40)
    })
    return (next: number) => {
      bottom = next
    }
  }

  const listTop = () => screen.getByRole('list').style.top

  it('lists under its button, and above it at the bottom of the window', async () => {
    const moveButton = layOut()
    const { user } = await open()

    moveButton(100)
    await user.click(toggle())
    expect(listTop()).toBe('104px')

    await user.click(toggle())
    moveButton(390)
    await user.click(toggle())
    // The button's top, 350, less the gap and the list's own height.
    expect(listTop()).toBe('246px')
  })

  it('follows its button when the page scrolls under it', async () => {
    const moveButton = layOut()
    const { user } = await open()

    moveButton(200)
    await user.click(toggle())
    moveButton(150)
    fireEvent.scroll(window)

    expect(listTop()).toBe('154px')
  })

  it('says it is working, and cannot be opened meanwhile', () => {
    render(<MoreMenu label="Plus" showLabel busy items={items()} />)

    expect(screen.getByRole('button', { name: 'Plus' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Plus' })).toHaveAttribute('aria-busy', 'true')
  })
})
