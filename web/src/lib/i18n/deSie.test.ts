import deSource from './de.ts?raw'
import { describe, expect, it } from 'vitest'

/**
 * German addresses the reader as « Sie » everywhere, guest-facing and host-facing alike (Pierre, 03/12): the arrival,
 * the upload page, the invitation, the replies, the console. A `du` form slipped into the invitation and the replies
 * once because a section was written apart from the rest; the file is read as text and any singular or plural
 * informal form of address fails. Comments are not copy and are skipped.
 *
 * Only forms that are never anything else are listed: lower-case `ihr` ("her", "their") and `Sie`-capitalised verbs
 * stay out, so there is no false positive. The imperatives are the ones this file has had.
 */

const withoutComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const INFORMAL = [
  /\b(du|Du|dich|Dich|dir|Dir|euch|Euch|seid|habt|könnt|wollt|müsst|bist|hast|kannst|willst|musst|wirst)\b/u,
  /\b(dein|Dein|euer|Euer|eure|Eure)\w*/u,
  /\b(Gib|Wähle|Speichere|Prüfe|Versuche es|Schalte|Sag|Füge|Behalte|Exportiere|Verringere|sprich|benenne|ändere)\b/u,
]

describe('de.ts: the formal address', () => {
  const lines = withoutComments(deSource).split('\n')

  it('reads the whole file', () => {
    expect(lines.length).toBeGreaterThan(4000)
  })

  it.each(INFORMAL.map((re) => [String(re), re] as const))(
    'has no informal form matching %s',
    (_name, re) => {
      const offending = lines
        .map((line, i) => [i + 1, line] as const)
        .filter(([, line]) => re.test(line))
        .map(([n, line]) => `${n}: ${line.trim().slice(0, 100)}`)

      expect(offending).toEqual([])
    },
  )
})
