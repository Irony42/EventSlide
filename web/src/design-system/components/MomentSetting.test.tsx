import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { fr } from '../../lib/i18n/fr'
import { LocaleProvider } from '../../lib/i18n/LocaleProvider'
import { MOMENTS, WALL_MOMENT_KINDS, wallMomentOf } from '../../lib/wallMoments'
import { MomentSetting } from './MomentSetting'

const AMBIANCES = [
  'minuit',
  'champagne',
  'veillee',
  'flocons',
  'sortilege',
  'billetdoux',
  'guinguette',
  'riviera',
  'noces',
  'cabaret',
  'bivouac',
] as const

const show = (ambiance: string, enabled = true, onChange = vi.fn(), disabled = false) =>
  render(
    <LocaleProvider initialLocale="fr">
      <MemoryRouter>
        <MomentSetting
          slug="camille-et-sacha"
          ambiance={ambiance}
          enabled={enabled}
          disabled={disabled}
          onChange={onChange}
        />
      </MemoryRouter>
    </LocaleProvider>,
  )

describe('MomentSetting', () => {
  it.each(['eventslide', 'champs', 'custom', ''])(
    'shows nothing for %j, which has no moment',
    (ambiance) => {
      const { container } = show(ambiance)
      expect(container).toBeEmptyDOMElement()
    },
  )

  it.each(AMBIANCES)('%s: one switch, with the sentence of its own moment', (ambiance) => {
    const kind = wallMomentOf(ambiance)!
    const { container } = show(ambiance)
    expect(container.querySelector('[data-moment-setting]')).toHaveAttribute(
      'data-moment-setting',
      kind,
    )
    expect(screen.getByRole('checkbox', { name: fr.admin.appearance.moment.title })).toBeChecked()
    expect(
      screen.getByText(fr.admin.appearance.moment.sentences[kind](MOMENTS[kind].shownSeconds)),
    ).toBeVisible()
  })

  it('has a different sentence for each of the nine moments', () => {
    const sentences = WALL_MOMENT_KINDS.map((kind) =>
      fr.admin.appearance.moment.sentences[kind](MOMENTS[kind].shownSeconds),
    )
    expect(new Set(sentences).size).toBe(9)
  })

  it('says « sur la télécommande du mur » for the host’s moments and not for the dates', () => {
    for (const kind of WALL_MOMENT_KINDS) {
      const sentence = fr.admin.appearance.moment.sentences[kind](10)
      expect(sentence.includes('télécommande du mur')).toBe(MOMENTS[kind].start === 'host')
    }
  })

  it('reports the switch the host flips', async () => {
    const onChange = vi.fn()
    show('noces', true, onChange)
    await userEvent.click(screen.getByRole('checkbox', { name: fr.admin.appearance.moment.title }))
    expect(onChange).toHaveBeenCalledWith(false)
  })

  it('shows an off switch as off, and a read-only one as disabled', () => {
    show('noces', false, vi.fn(), true)
    const box = screen.getByRole('checkbox', { name: fr.admin.appearance.moment.title })
    expect(box).not.toBeChecked()
    expect(box).toBeDisabled()
  })

  it('offers « Voir un essai » on the wall’s rehearsal address, in a new tab, still usable when read-only', () => {
    show('noces', true, vi.fn(), true)
    const link = screen.getByRole('link', { name: new RegExp(fr.admin.appearance.moment.tryLink) })
    expect(link).toHaveAttribute('href', '/e/camille-et-sacha/display?moment=essai')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })
})
