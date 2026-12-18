import { openSync } from 'fontkit'

/** The parts of a fontkit font this tool reads (the package's own typings declare fewer). */
interface ReadFont {
  readonly familyName: string
  readonly subfamilyName: string
  readonly copyright?: string
  readonly name: { readonly records: Record<string, { en?: string } | undefined> }
  readonly variationAxes: Record<string, AxisRange>
  hasGlyphForCodePoint(code: number): boolean
}

/**
 * What a person must know about a font file **before** adding it to the photo book (spec 46, 4.1, "étape
 * zéro"): is it variable (pdfkit cannot draw a variable font: one static instance per weight is needed),
 * does its copyright line reserve a name (an OFL family with a *Reserved Font Name* whose instance is
 * modified must be renamed), and does it have the glyphs of the seven languages.
 *
 * Run by hand, never at run time:
 *
 *     npx tsx -e "import('./scripts/fonts/inspectFont.ts').then((m) => m.runCli(process.argv.slice(1), console.log))" -- file.ttf ...
 *
 * **The instancing itself** (the spike's finding, spec 46 B1): fontkit reads a variable font and can
 * evaluate an outline at an axis position, but it writes nothing but the default master, so there is
 * no pure-node instancer in the dependency tree, and one written here would drop the GPOS kerning and
 * the hinting that fonttools keeps. The instance is made with `fonttools varLib.instancer` (Python, or
 * its Pyodide build from node), by hand, once per face; the `.ttf` that comes out is what is committed.
 * See section 4.1 of spec 46.
 */

/** Accents and letters the seven languages (fr, de, en, es, it, nl, pt) of the book's words and names need. */
export const SEVEN_LANGUAGES = 'àâäçéèêëîïôöùûüÿœæÀÉÈÇßÄÖÜñáíóúÑãõÃÕĳĲìòÌ'

export interface AxisRange {
  readonly min: number
  readonly default: number
  readonly max: number
}

export type FontVerdict = 'static' | 'instance' | 'instance-and-rename'

export interface FontReport {
  readonly file: string
  readonly family: string
  readonly style: string
  readonly variable: boolean
  readonly axes: Readonly<Record<string, AxisRange>>
  readonly copyright: string | undefined
  readonly license: string | undefined
  /** The name a copyright line reserves (`with Reserved Font Name "X"`), or `null`. */
  readonly reservedFontName: string | null
  /** Characters of the text the face lacks. */
  readonly missing: readonly string[]
  readonly verdict: FontVerdict
}

/** The Reserved Font Name a copyright statement declares, if it declares one. */
export const reservedFontName = (copyright: string | undefined): string | null => {
  const match = /reserved font names?\s+[“"'‘]([^”"'’]+)[”"'’]/i.exec(copyright ?? '')
  return match === null ? null : (match[1] as string).trim()
}

/** What to do with a face: nothing, an instance per weight, or an instance under another name. */
export const verdictOf = (variable: boolean, reserved: string | null): FontVerdict => {
  if (!variable) return 'static'
  return reserved === null ? 'instance' : 'instance-and-rename'
}

export const inspectFont = (file: string, text: string = SEVEN_LANGUAGES): FontReport => {
  const font = openSync(file) as unknown as ReadFont
  const axes: Record<string, AxisRange> = {}
  for (const [tag, axis] of Object.entries(font.variationAxes)) {
    axes[tag] = { min: axis.min, default: axis.default, max: axis.max }
  }
  const variable = Object.keys(axes).length > 0
  const reserved = reservedFontName(font.copyright)
  return {
    file,
    family: font.familyName,
    style: font.subfamilyName,
    variable,
    axes,
    copyright: font.copyright,
    license: font.name.records['license']?.en,
    reservedFontName: reserved,
    missing: [...new Set(text)].filter(
      (c) => c !== ' ' && !font.hasGlyphForCodePoint(c.codePointAt(0) as number),
    ),
    verdict: verdictOf(variable, reserved),
  }
}

/** One line for a person: what the face is, and what is wrong with it. */
export const describeFont = (r: FontReport): string => {
  const axes = Object.entries(r.axes)
    .map(([tag, a]) => `${tag} ${a.min}-${a.max}`)
    .join(', ')
  const flags = [
    r.verdict,
    ...(axes === '' ? [] : [axes]),
    ...(r.reservedFontName === null ? [] : [`RESERVED NAME "${r.reservedFontName}"`]),
    ...(r.missing.length === 0 ? [] : [`MISSING ${r.missing.join('')}`]),
  ]
  return `${r.file}: ${r.family} ${r.style}, ${flags.join(', ')}`
}

export const runCli = (
  files: readonly string[],
  log: (line: string) => void,
  text: string = SEVEN_LANGUAGES,
): number => {
  if (files.length === 0) {
    log('usage: inspectFont <font file>...')
    return 1
  }
  let code = 0
  for (const file of files) {
    try {
      const report = inspectFont(file, text)
      log(describeFont(report))
      code = Math.max(code, Math.min(1, report.missing.length))
    } catch (cause) {
      log(`${file}: ${(cause as Error).message}`)
      code = 1
    }
  }
  return code
}
