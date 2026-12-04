import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AuthForm, type AuthFormProps } from './AuthForm'
import { Icon } from '../../../design-system/components/Icon'
import buttonStyles from '../../../design-system/components/Button.module.css'
import { classesOf, cls } from '../../../testing/classesOf'

/**
 * The submit of a sign-in form: the plain primary button unless the page asks for the seal (the
 * way in: signing in, opening a new account), which then carries a glyph, forward unless the page
 * names another; a destructive form keeps the red button, with no glyph.
 */
const glyphOf = (name: Parameters<typeof Icon>[0]['name']): string | null => {
  const { container, unmount } = render(<Icon name={name} />)
  const d = container.querySelector('path')?.getAttribute('d') ?? null
  unmount()
  return d
}

const sealGlyph = (button: HTMLElement): string | null =>
  button.querySelector(`.${cls(buttonStyles, 'sealDisc')} svg path`)?.getAttribute('d') ?? null

const renderForm = (props: Partial<AuthFormProps> = {}) =>
  render(
    <AuthForm
      title="Connexion"
      error={null}
      submitting={false}
      submitLabel="Se connecter"
      onSubmit={vi.fn()}
      {...props}
    >
      <input aria-label="Adresse e-mail" />
    </AuthForm>,
  )

describe('AuthForm submit', () => {
  it('is the primary button, with no glyph, when the page asks for nothing else', () => {
    renderForm({ submitLabel: 'Enregistrer' })
    const submit = screen.getByRole('button', { name: 'Enregistrer' })

    expect(classesOf(submit)).toContain(cls(buttonStyles, 'primary'))
    expect(submit.querySelector('svg')).toBeNull()
  })

  it('is a seal carrying the forward arrow when the page asks for the seal and names no glyph', () => {
    const arrow = glyphOf('arrow')
    renderForm({ submitVariant: 'seal' })
    const submit = screen.getByRole('button', { name: 'Se connecter' })

    expect(classesOf(submit)).toContain(cls(buttonStyles, 'seal'))
    expect(sealGlyph(submit)).toBe(arrow)
  })

  it('carries the glyph the page chose', () => {
    const check = glyphOf('check')
    renderForm({
      submitLabel: 'Confirmer et ouvrir mon compte',
      submitVariant: 'seal',
      submitIcon: 'check',
    })

    expect(sealGlyph(screen.getByRole('button', { name: 'Confirmer et ouvrir mon compte' }))).toBe(
      check,
    )
  })

  it('keeps the red button, with no glyph, for a destructive form', () => {
    renderForm({
      submitLabel: 'Supprimer mon compte',
      submitVariant: 'danger',
      submitIcon: 'check',
    })
    const submit = screen.getByRole('button', { name: 'Supprimer mon compte' })

    expect(classesOf(submit)).toContain(cls(buttonStyles, 'danger'))
    expect(submit.querySelector('svg')).toBeNull()
  })
})
