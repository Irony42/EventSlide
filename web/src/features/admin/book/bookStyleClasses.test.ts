import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** A CSS module gives `undefined` for a class it does not have: the element is drawn with no style, and nothing says so. */
/** Classes a component names as a hook and styles nowhere: harmless, and listed so that no new one hides among them. */
const HOOKS = [
  'BookFsToolbar.tsx label',
  'BookFullscreen.tsx pagesButton',
  'BookRiso.tsx rsContain',
]

const folder = __dirname
const components = readdirSync(folder).filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx'))

const classesOf = (module: string): Set<string> => {
  const css = readFileSync(join(folder, module), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  return new Set([...css.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]!))
}

const missing = (file: string): string[] => {
  const source = readFileSync(join(folder, file), 'utf8')
  return [...source.matchAll(/import (\w+) from '(\.[^']*\.module\.css)'/g)].flatMap(
    ([, name, module]) => {
      const known = classesOf(module!)
      // The class names written out; one built from a template is not checked.
      const used = source.matchAll(new RegExp(`\\b${name}(?:\\['([\\w-]+)'\\]|\\.(\\w+))`, 'g'))
      return [...used]
        .map((m) => m[1] ?? m[2]!)
        .filter((cls) => !known.has(cls) && !HOOKS.includes(`${file} ${cls}`))
        .map((cls) => `${file}: ${name}['${cls}'] is not in ${module}`)
    },
  )
}

describe("the book components' CSS modules", () => {
  it('have every class their component asks of them', () => {
    expect(components.length).toBeGreaterThan(20)
    expect(components.flatMap(missing)).toEqual([])
  })
})
