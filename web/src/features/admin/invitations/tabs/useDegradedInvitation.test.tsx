import { useRef } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from '../../../../testing/renderWithProviders'
import type { PrintCardInvitation } from '../../../../lib/print/cardInvitation'
import { useDegradedInvitation } from './useDegradedInvitation'

const LONG =
  'Apportez un plat à partager, une chaise pliante, et beaucoup de bonne humeur pour ce soir-là.'
const INVITATION: PrintCardInvitation = {
  eyebrow: 'Invitation',
  day: 'samedi 13 mars 2027',
  dayShort: '13 mars 2027',
  dayLong: 'samedi 13 mars',
  stamp: 'venez',
  eco: false,
  collar: 'line',
  dayMonth: '13 mars',
  moreLabel: 'La suite sur la page.',
  hours: '20 h',
  venue: 'chez Léa',
  address: null,
  message: LONG,
  more: null,
  link: 'app.example.test/i/ABC',
  year: '2027',
  moments: [{ when: '20 h', label: 'Verres' }],
  dress: 'chemise à fleurs',
  circled: null,
  reply: null,
  replyOn: false,
  short: false,
}

/** A card whose text is reported cut until `okAfter` blocks have been given up. */
function Probe({
  okAfter,
  fitKey = 'probe',
  cardsKey = '',
}: {
  readonly okAfter: number | (() => number)
  readonly fitKey?: string
  readonly cardsKey?: string
}) {
  const root = useRef<HTMLDivElement>(null)
  const result = useDegradedInvitation(root, INVITATION, fitKey, { cardsKey })
  const clipped = result.dropped.length < (typeof okAfter === 'number' ? okAfter : okAfter())
  return (
    <div ref={root}>
      <span data-testid="text" {...(clipped ? { 'data-clipped': 'true' } : {})} />
      <output data-testid="dropped">{result.dropped.join(',')}</output>
      <output data-testid="stuck">{String(result.stuck)}</output>
    </div>
  )
}

/** A card with a copy shown besides the one measured for the paper (the print tab's preview). */
function Shown({ okAfter, shownCut }: { readonly okAfter: number; readonly shownCut: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const preview = useRef<HTMLDivElement>(null)
  const result = useDegradedInvitation(root, INVITATION, 'shown', { preview })
  const clipped = result.dropped.length < okAfter
  return (
    <>
      <div ref={root}>
        <span {...(clipped ? { 'data-clipped': 'true' } : {})} />
      </div>
      <div ref={preview}>
        <span {...(shownCut ? { 'data-clipped': 'true' } : {})} />
      </div>
      <output data-testid="dropped">{result.dropped.join(',')}</output>
      <output data-testid="stuck">{String(result.stuck)}</output>
    </>
  )
}

describe('useDegradedInvitation', () => {
  afterEach(() => void Reflect.deleteProperty(document, 'fonts'))

  it('gives up the « tenue » line, then the programme, one block per render, until nothing is cut', async () => {
    renderWithProviders(<Probe okAfter={2} />)
    expect(await screen.findByTestId('dropped')).toHaveTextContent('dress,programme')
    expect(screen.getByTestId('stuck')).toHaveTextContent('false')
  })

  it('keeps everything on a card that fits', async () => {
    renderWithProviders(<Probe okAfter={0} />)
    await new Promise((done) => setTimeout(done, 100))
    expect(screen.getByTestId('dropped')).toHaveTextContent('')
  })

  it('says it is stuck, once, when everything is given up and a text is still cut (no render loop)', async () => {
    renderWithProviders(<Probe okAfter={99} />)
    expect(await screen.findByText('dress,programme,word')).toBeInTheDocument()
    expect(await screen.findByText('true')).toBeInTheDocument()
  })

  it('tells the host when a card that gave a block up is still cut in the preview, and gives up no more', async () => {
    renderWithProviders(<Shown okAfter={1} shownCut />)

    await waitFor(() => expect(screen.getByTestId('stuck')).toHaveTextContent('true'))
    expect(screen.getByTestId('dropped')).toHaveTextContent(/^dress$/)
  })

  it('never changes a card that holds on paper for a text cut in the preview alone', async () => {
    renderWithProviders(<Shown okAfter={0} shownCut />)
    await new Promise((done) => setTimeout(done, 100))

    expect(screen.getByTestId('dropped')).toHaveTextContent('')
    expect(screen.getByTestId('stuck')).toHaveTextContent('false')
  })

  it.each([
    ['another design, shape or title', { fitKey: 'other' }],
    ['another list of cards', { cardsKey: 'other' }],
  ])('starts again from the host’s whole card with %s', async (_, change) => {
    const { rerender } = renderWithProviders(<Probe okAfter={99} />)
    expect(await screen.findByText('dress,programme,word')).toBeInTheDocument()
    expect(await screen.findByText('true')).toBeInTheDocument()

    rerender(<Probe okAfter={1} {...change} />)

    await waitFor(() => expect(screen.getByTestId('dropped')).toHaveTextContent(/^dress$/))
    expect(screen.getByTestId('stuck')).toHaveTextContent('false')
  })

  it('starts again when a face arrives late: what was given up on a stand-in face comes back', async () => {
    const fonts = Object.assign(new EventTarget(), { ready: Promise.resolve() })
    Object.defineProperty(document, 'fonts', { configurable: true, value: fonts })
    let okAfter = 99
    renderWithProviders(<Probe okAfter={() => okAfter} />)
    expect(await screen.findByText('dress,programme,word')).toBeInTheDocument()
    expect(await screen.findByText('true')).toBeInTheDocument()

    okAfter = 1
    act(() => void fonts.dispatchEvent(new Event('loadingdone')))

    expect(screen.getByTestId('dropped')).toHaveTextContent(/^dress$/)
    expect(screen.getByTestId('stuck')).toHaveTextContent('false')
  })
})
