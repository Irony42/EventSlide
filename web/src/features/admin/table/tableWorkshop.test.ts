import { describe, expect, it } from 'vitest'
import { TABLE_PANELS, objectAllowed, objectsFor, tablePanelAfterKey } from './tableWorkshop'

describe('the rail', () => {
  it('has five entries and moves with the arrows, Home and End, wrapping round', () => {
    expect(TABLE_PANELS).toHaveLength(5)
    expect(tablePanelAfterKey('object', 'ArrowDown')).toBe('collection')
    expect(tablePanelAfterKey('print', 'ArrowRight')).toBe('object')
    expect(tablePanelAfterKey('object', 'ArrowUp')).toBe('print')
    expect(tablePanelAfterKey('content', 'ArrowLeft')).toBe('collection')
    expect(tablePanelAfterKey('content', 'Home')).toBe('object')
    expect(tablePanelAfterKey('content', 'End')).toBe('print')
    expect(tablePanelAfterKey('content', 'a')).toBeNull()
  })
})

describe('roles', () => {
  it('gives a moderator the challenges and their cards, and nothing that reads the replies or the menu', () => {
    expect(objectsFor(false)).toEqual(['defis', 'cartes'])
    expect(objectAllowed('menu', false)).toBe('defis')
    expect(objectAllowed('service', false)).toBe('defis')
    expect(objectAllowed('cartes', false)).toBe('cartes')
  })

  it('gives the host all five', () => {
    expect(objectsFor(true)).toEqual(['service', 'defis', 'cartes', 'menu', 'places'])
    expect(objectAllowed('places', true)).toBe('places')
  })
})
