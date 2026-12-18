import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { inspectFont, reservedFontName, runCli } from './inspectFont'

const ROOT = join(__dirname, '..', '..')
const server = (name: string): string => join(ROOT, 'src/infrastructure/media/fonts', name)
const web = (name: string): string => join(ROOT, 'web/src/design-system/fonts', name)

describe('inspectFont', () => {
  it('calls a static face static, with its licence and no reserved name', () => {
    const report = inspectFont(server('Caveat-Bold.ttf'))

    expect(report).toMatchObject({
      family: 'Caveat',
      variable: false,
      verdict: 'static',
      reservedFontName: null,
    })
    expect(report.license).toContain('SIL Open Font License')
    expect(report.missing).toEqual([])
  })

  it('calls a variable face variable and says its axes: pdfkit cannot draw it as it is', () => {
    const report = inspectFont(web('BricolageGrotesque-latin.woff2'), 'abc')

    expect(report.variable).toBe(true)
    expect(report.verdict).toBe('instance')
    expect(report.axes['opsz']).toMatchObject({ min: expect.any(Number), max: expect.any(Number) })
  })

  it('lists the characters a face lacks', () => {
    expect(inspectFont(server('Inter-Regular.ttf'), 'a漢').missing).toEqual(['漢'])
  })

  it('refuses nothing it can read, and says what it cannot', () => {
    expect(() => inspectFont(server('OFL-Inter.txt'))).toThrow()
  })
})

describe('reservedFontName', () => {
  it.each([
    ['Copyright 2011 The Foo Project Authors (x), with Reserved Font Name "Foo".', 'Foo'],
    ['Copyright (c) 2010, Acme (a@b.c), with Reserved Font Names ‘Bar’ and ‘Baz’.', 'Bar'],
    ['Copyright 2020 The Fraunces Project Authors (github.com/undercasetype/Fraunces)', null],
    [null, null],
  ])('reads %j as %j', (line, expected) => {
    expect(reservedFontName(line)).toBe(expected)
  })
})

describe('runCli', () => {
  it('prints one line a file, and exits 0 when every face has the seven languages', () => {
    const lines: string[] = []

    const code = runCli([server('Inter-Regular.ttf'), server('Caveat-Bold.ttf')], (line) =>
      lines.push(line),
    )

    expect(code).toBe(0)
    expect(lines).toHaveLength(2)
    expect(lines[1]).toContain('Caveat')
  })

  it('exits 1 with a usage line when given nothing, and for a file it cannot read', () => {
    const lines: string[] = []

    expect(runCli([], (line) => lines.push(line))).toBe(1)
    expect(runCli([server('OFL-Inter.txt')], (line) => lines.push(line))).toBe(1)
    expect(lines[0]).toContain('usage')
  })
})
