import { describe, expect, it } from 'vitest'
import ACCOUNTS_CSS from './AccountsPage.module.css?raw'
import ANNOUNCEMENTS_CSS from './announcements/AnnouncementsPage.module.css?raw'
import AUDIT_CSS from './AuditPage.module.css?raw'
import TABLE_CSS from './components/Table.module.css?raw'

/**
 * The console on a narrow screen. jsdom lays nothing out, so these hold the declarations each rule
 * rests on; the widths themselves were measured in a browser at 360, 390, 768 and 1440 px.
 */

/** The declarations of the first rule whose selector is exactly `selector`. */
const rule = (css: string, selector: string): string => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const found = new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`).exec(css)?.[1]
  if (found === undefined) throw new Error(`no rule ${selector}`)
  return found
}

describe('the console’s tables', () => {
  it('keep what they hold inside the scrolling wrapper, the hidden labels included', () => {
    // Without a positioned wrapper, the absolutely positioned `.visually-hidden` label of a
    // column escapes its overflow and widens the whole page.
    expect(rule(TABLE_CSS, '.wrap')).toMatch(/position: relative;/)
    expect(rule(TABLE_CSS, '.wrap')).toMatch(/overflow-x: auto;/)
  })

  it('let the long headings of the accounts table wrap, so its columns fit a laptop', () => {
    expect(rule(TABLE_CSS, '.table.wrapping thead th')).toMatch(/white-space: normal;/)
  })

  it('give an address, a client’s name and a subject a width of their own', () => {
    expect(rule(ACCOUNTS_CSS, '.address')).toMatch(/min-inline-size: \d+ch;/)
    expect(rule(ACCOUNTS_CSS, '.clients')).toMatch(/min-inline-size: \d+ch;/)
    expect(rule(ANNOUNCEMENTS_CSS, '.subject')).toMatch(/min-inline-size: \d+ch;/)
  })

  it('stack the acts on an account, one under the other', () => {
    expect(rule(ACCOUNTS_CSS, '.acts')).toMatch(/flex-direction: column;/)
  })
})

describe('the operator’s log', () => {
  it('breaks a client’s name that is one very long word rather than widening the page', () => {
    expect(rule(AUDIT_CSS, '.client')).toMatch(/overflow-wrap: anywhere;/)
  })
})
