import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  describeFont,
  inspectFont,
  reservedFontName,
  runCli,
  verdictOf,
  type FontReport,
} from './inspectFont'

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
    [undefined, null],
  ])('reads %j as %j', (line, expected) => {
    expect(reservedFontName(line)).toBe(expected)
  })
})

describe('verdictOf', () => {
  it.each([
    [false, null, 'static'],
    [false, 'Archivo', 'static'],
    [true, null, 'instance'],
    [true, 'Archivo', 'instance-and-rename'],
  ] as const)('variable %j with reserved name %j is %s', (variable, reserved, verdict) => {
    expect(verdictOf(variable, reserved)).toBe(verdict)
  })
})

describe('describeFont', () => {
  const base: FontReport = {
    file: 'x.ttf',
    family: 'X',
    style: 'Bold',
    variable: false,
    axes: {},
    copyright: undefined,
    license: undefined,
    reservedFontName: null,
    missing: [],
    verdict: 'static',
  }

  it('says only what is the case: a clean static face is one short line', () => {
    expect(describeFont(base)).toBe('x.ttf: X Bold, static')
  })

  it('shouts the axes, the reserved name and the missing glyphs', () => {
    const line = describeFont({
      ...base,
      verdict: 'instance-and-rename',
      axes: { wght: { min: 100, default: 400, max: 900 } },
      reservedFontName: 'Archivo',
      missing: ['ĳ', 'ß'],
    })

    expect(line).toBe(
      'x.ttf: X Bold, instance-and-rename, wght 100-900, RESERVED NAME "Archivo", MISSING ĳß',
    )
  })
})

describe('runCli', () => {
  it('prints one line a file, and exits 0 when every face has the seven languages', () => {
    const lines: string[] = []

    const code = runCli(
      [server('Inter-Regular.ttf'), web('BricolageGrotesque-latin.woff2')],
      (line) => lines.push(line),
      'abc',
    )

    expect(code).toBe(0)
    expect(lines).toHaveLength(2)
    expect(lines[1]).toContain('instance')
  })

  it('exits 1 when a face lacks a glyph of the text', () => {
    const lines: string[] = []

    expect(runCli([server('Inter-Regular.ttf')], (line) => lines.push(line), 'a漢')).toBe(1)
    expect(lines[0]).toContain('MISSING 漢')
  })

  it('exits 1 with a usage line when given nothing, and for a file it cannot read', () => {
    const lines: string[] = []

    expect(runCli([], (line) => lines.push(line))).toBe(1)
    expect(runCli([server('OFL-Inter.txt')], (line) => lines.push(line))).toBe(1)
    expect(lines[0]).toContain('usage')
  })
})
